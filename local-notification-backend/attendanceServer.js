const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { URL } = require('url');
const {
  AttendanceEngineError,
  closeAttendanceWindow,
  closeSessionWithChallenge,
  createOrRefreshChallenge,
  createRateLimiter,
  getChallengeStatus,
  submitAttendance,
  verifyAttendanceChallenge,
} = require('./attendanceEngine');

const MAX_BODY_BYTES = 64 * 1024;
const MAX_ATTACHMENT_BINARY_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_ATTACHMENT_BODY_BYTES = 15 * 1024 * 1024; // ~14 MB base64 + JSON envelope
const DEFAULT_UPLOADS_DIR = path.resolve(__dirname, 'uploads', 'leave-attachments');
const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

/**
 * Menentukan nilai header `Access-Control-Allow-Origin` dari environment variable atau wildcard.
 * - Tugas: Mengembalikan `process.env.CORS_ALLOWED_ORIGIN` jika tersedia, atau `'*'`.
 * - Mengurus: Konfigurasi CORS untuk endpoint presensi dan lampiran.
 * - Berkaitan dengan: `sendJson` dan `createAttendanceRequestHandler` di `attendanceServer.js`.
 */
const resolveCorsOrigin = () => {
  const configured = String(process.env.CORS_ALLOWED_ORIGIN || '').trim();
  return configured || '*';
};

/**
 * Mengirim respons HTTP JSON dengan header CORS dan cache-control `no-store`.
 * - Tugas: Menulis status code, header standar JSON/CORS, dan payload ter-serialisasi ke `res`.
 * - Mengurus: Objek respons HTTP (`res`).
 * - Berkaitan dengan: `resolveCorsOrigin` dan semua handler di `createAttendanceRequestHandler`.
 */
const sendJson = (res, statusCode, payload) => {
  const allowOrigin = resolveCorsOrigin();
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Cache-Control': 'no-store',
    ...(allowOrigin !== '*' ? { Vary: 'Origin' } : {}),
  });
  res.end(JSON.stringify(payload));
};

/**
 * Membaca body request HTTP berformat JSON dengan batas ukuran maksimal tertentu.
 * - Tugas: Mengumpulkan stream data `req`, membatasi byte masuk, dan mem-parsing payload JSON.
 * - Mengurus: Stream request HTTP dan validasi error `PAYLOAD_TOO_LARGE` / `INVALID_JSON`.
 * - Berkaitan dengan: `AttendanceEngineError` dan endpoint POST di `attendanceServer.js`.
 */
const readJsonBody = (req, maxBytes = MAX_BODY_BYTES) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        reject(new AttendanceEngineError(413, 'PAYLOAD_TOO_LARGE', 'Ukuran payload terlalu besar.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new AttendanceEngineError(400, 'INVALID_JSON', 'Body JSON tidak valid.'));
      }
    });

    req.on('error', (error) => reject(error));
  });

/**
 * Memverifikasi Bearer Firebase ID Token dari header `Authorization`.
 * - Tugas: Memastikan header Bearer ada, layanan `auth` siap, lalu memanggil `auth.verifyIdToken`.
 * - Mengurus: Autentikasi pengguna pada endpoint API presensi.
 * - Berkaitan dengan: Firebase Admin Auth, `AttendanceEngineError`, dan `createAttendanceRequestHandler`.
 */
const authenticateBearerToken = async (req, auth) => {
  const header = String(req.headers.authorization || '').trim();
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) {
    throw new AttendanceEngineError(
      401,
      'UNAUTHENTICATED',
      'Token autentikasi wajib dikirimkan.'
    );
  }
  if (!auth) {
    throw new AttendanceEngineError(
      503,
      'AUTH_UNAVAILABLE',
      'Layanan autentikasi server belum siap.'
    );
  }

  try {
    return await auth.verifyIdToken(match[1].trim());
  } catch {
    throw new AttendanceEngineError(
      401,
      'INVALID_AUTH_TOKEN',
      'Sesi login Anda tidak valid atau kedaluwarsa. Silakan login ulang.'
    );
  }
};

/**
 * Mengambil alamat IP klien dari socket atau header `x-forwarded-for` jika `TRUST_PROXY=true`.
 * - Tugas: Mengekstrak IP asal klien untuk keperluan rate limiting.
 * - Mengurus: Metadata alamat IP pada objek `req`.
 * - Berkaitan dengan: `rateLimiter` dan endpoint `verify`/`submit` di `attendanceServer.js`.
 */
const getClientIp = (req) => {
  if (String(process.env.TRUST_PROXY || '').toLowerCase() === 'true') {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (forwarded) return forwarded;
  }
  return req.socket?.remoteAddress || 'unknown';
};

/**
 * Memvalidasi format ID file lampiran izin agar hanya menerima karakter hex aman.
 * - Tugas: Memeriksa apakah `rawId` cocok dengan pola hex 16–48 karakter guna mencegah path traversal.
 * - Mengurus: Sanitasi parameter `fileId` pada endpoint lampiran.
 * - Berkaitan dengan: Endpoint GET/DELETE `/api/attendance/leave-attachments/...` di `attendanceServer.js`.
 */
const safeFileId = (rawId) => {
  const clean = String(rawId || '').trim();
  return /^[a-f0-9]{16,48}$/.test(clean) ? clean : '';
};

/**
 * Membandingkan token akses lampiran secara aman terhadap timing attack.
 * - Tugas: Menggunakan `crypto.timingSafeEqual` untuk mencocokkan token baca yang diharapkan dan yang diterima.
 * - Mengurus: Validasi `readToken` lampiran dokumen izin.
 * - Berkaitan dengan: Endpoint GET `/api/attendance/leave-attachments/file/...` di `attendanceServer.js`.
 */
const safeAttachmentTokenMatch = (expected, actual) => {
  if (typeof expected !== 'string' || typeof actual !== 'string' || !expected || !actual) {
    return false;
  }
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/**
 * Membuat request handler HTTP untuk seluruh endpoint `/api/attendance/*`.
 * - Tugas: Mengembalikan fungsi async `(req, res)` yang merutekan health check, challenge QR/kode manual, penutupan sesi, verifikasi/submit presensi, serta unggah/hapus/unduh lampiran izin.
 * - Mengurus: Autentikasi Bearer, pembacaan/penulisan file lokal lampiran, pemanggilan fungsi `attendanceEngine.js`, dan penanganan error terstruktur.
 * - Berkaitan dengan: `attendanceEngine.js`, `attachAttendanceRoutes`, `createAttendanceHttpServer`, dan `local-notification-backend/index.js`.
 */
const createAttendanceRequestHandler = ({
  db,
  auth,
  rateLimiter = createRateLimiter(),
  nowProvider = () => Date.now(),
  uploadsDir = DEFAULT_UPLOADS_DIR,
}) => {
  return async (req, res) => {
    if (req.method === 'OPTIONS') {
      sendJson(res, 204, {});
      return true;
    }

    const urlObj = new URL(req.url || '/', 'http://localhost');
    const pathname = urlObj.pathname;

    if (!pathname.startsWith('/api/attendance')) {
      return false;
    }

    if (req.method === 'GET' && pathname === '/api/attendance/health') {
      sendJson(res, 200, {
        ok: true,
        service: 'labsync-attendance',
        status: 'UP',
        timestamp: new Date(nowProvider()).toISOString(),
      });
      return true;
    }

    if (req.method === 'GET' && pathname.startsWith('/api/attendance/leave-attachments/file/')) {
      const rawFileId = decodeURIComponent(
        pathname.slice('/api/attendance/leave-attachments/file/'.length)
      );
      const fileId = safeFileId(rawFileId);
      const token = String(urlObj.searchParams.get('token') || '').trim();

      if (!fileId || !token) {
        sendJson(res, 404, { ok: false, code: 'NOT_FOUND', error: 'Dokumen tidak ditemukan.' });
        return true;
      }

      const metaPath = path.join(uploadsDir, `${fileId}.meta.json`);
      const dataPath = path.join(uploadsDir, `${fileId}.bin`);
      if (!fs.existsSync(metaPath) || !fs.existsSync(dataPath)) {
        sendJson(res, 404, { ok: false, code: 'NOT_FOUND', error: 'Dokumen tidak ditemukan.' });
        return true;
      }

      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        if (!safeAttachmentTokenMatch(meta.readToken, token)) {
          sendJson(res, 403, { ok: false, code: 'FORBIDDEN', error: 'Akses dokumen ditolak.' });
          return true;
        }
        const buf = fs.readFileSync(dataPath);
        const allowOrigin = resolveCorsOrigin();
        const safeName = String(meta.fileName || 'lampiran').replace(/["\r\n]/g, '_');
        res.writeHead(200, {
          'Content-Type': meta.mimeType || 'application/octet-stream',
          'Content-Length': buf.length,
          'Content-Disposition': `inline; filename="${safeName}"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, max-age=3600',
          'Access-Control-Allow-Origin': allowOrigin,
        });
        res.end(buf);
      } catch {
        sendJson(res, 500, { ok: false, code: 'INTERNAL_ERROR', error: 'Gagal membaca dokumen.' });
      }
      return true;
    }

    try {
      const nowMs = nowProvider();
      const clientIp = getClientIp(req);
      const decodedToken = await authenticateBearerToken(req, auth);
      const uid = String(decodedToken?.uid || '').trim();
      if (!uid) {
        throw new AttendanceEngineError(401, 'UNAUTHENTICATED', 'Identitas user tidak valid.');
      }

      if (req.method === 'GET' && pathname.startsWith('/api/attendance/challenge/')) {
        const sessionId = decodeURIComponent(
          pathname.slice('/api/attendance/challenge/'.length)
        ).trim();
        const refreshQr = urlObj.searchParams.get('refreshQr') === 'true';
        const regenCode = urlObj.searchParams.get('regenCode') === 'true';
        const result =
          refreshQr || regenCode
            ? await createOrRefreshChallenge({
                db,
                uid,
                sessionId,
                startSession: false,
                forceRefreshQr: refreshQr,
                regenerateManualCode: regenCode,
                nowMs,
              })
            : await getChallengeStatus({
                db,
                uid,
                sessionId,
                nowMs,
              });
        sendJson(res, 200, { ok: true, data: result });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/attendance/challenge') {
        const body = await readJsonBody(req);
        const result = await createOrRefreshChallenge({
          db,
          uid,
          sessionId: body.sessionId,
          startSession: body.startSession === true,
          forceRefreshQr: body.forceRefreshQr === true,
          regenerateManualCode: body.regenerateManualCode === true,
          invalidatePreviousQr: body.invalidatePreviousQr === true,
          nowMs,
        });
        sendJson(res, 200, { ok: true, data: result });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/attendance/challenge/close') {
        const body = await readJsonBody(req);
        const result = await closeAttendanceWindow({
          db,
          uid,
          sessionId: body.sessionId,
          nowMs,
        });
        sendJson(res, 200, {
          ok: true,
          message: 'Presensi sesi berhasil dikunci. Mahasiswa tidak dapat absen sampai dibuka kembali.',
          data: result,
        });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/attendance/session/close') {
        const body = await readJsonBody(req);
        const result = await closeSessionWithChallenge({
          db,
          uid,
          sessionId: body.sessionId,
          nowMs,
        });
        sendJson(res, 200, {
          ok: true,
          message: 'Sesi praktikum dan kode presensi berhasil ditutup.',
          data: result,
        });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/attendance/verify') {
        const body = await readJsonBody(req);
        const result = await verifyAttendanceChallenge({
          db,
          rateLimiter,
          uid,
          clientIp,
          method: body.method,
          qrData: body.qrData,
          qrToken: body.qrToken,
          manualCode: body.manualCode,
          sessionId: body.sessionId,
          location: body.location,
          nowMs,
        });
        sendJson(res, 200, { ok: true, data: result });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/attendance/submit') {
        const body = await readJsonBody(req);
        const result = await submitAttendance({
          db,
          rateLimiter,
          uid,
          clientIp,
          method: body.method,
          qrData: body.qrData,
          qrToken: body.qrToken,
          manualCode: body.manualCode,
          sessionId: body.sessionId,
          notes: body.notes,
          location: body.location,
          nowMs,
        });
        sendJson(res, 200, {
          ok: true,
          message: 'Presensi berhasil dicatat.',
          data: result,
        });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/attendance/leave-attachments') {
        const body = await readJsonBody(req, MAX_ATTACHMENT_BODY_BYTES);
        const fileName = String(body.fileName || '').trim();
        const mimeType = String(body.mimeType || '').trim().toLowerCase();
        const base64Data = String(body.base64Data || '')
          .replace(/^data:[^;]+;base64,/i, '')
          .trim();

        if (!fileName || !base64Data) {
          throw new AttendanceEngineError(
            400,
            'VALIDATION_ERROR',
            'Nama file dan isi dokumen wajib dikirim.'
          );
        }

        if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(mimeType)) {
          throw new AttendanceEngineError(
            400,
            'VALIDATION_ERROR',
            'Format file tidak didukung. Harap unggah file PDF, JPG, atau PNG.'
          );
        }

        const buffer = Buffer.from(base64Data, 'base64');
        if (!buffer.length || buffer.length > MAX_ATTACHMENT_BINARY_BYTES) {
          throw new AttendanceEngineError(
            400,
            'VALIDATION_ERROR',
            'Ukuran file tidak valid atau melebihi 10 MB.'
          );
        }

        fs.mkdirSync(uploadsDir, { recursive: true });
        const fileId = crypto.randomBytes(12).toString('hex');
        const readToken = crypto.randomBytes(18).toString('base64url');
        const cleanName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'lampiran';

        const meta = {
          fileId,
          ownerUid: uid,
          fileName: cleanName,
          mimeType,
          fileSize: buffer.length,
          readToken,
          uploadedAt: new Date(nowMs).toISOString(),
        };

        fs.writeFileSync(path.join(uploadsDir, `${fileId}.bin`), buffer);
        fs.writeFileSync(path.join(uploadsDir, `${fileId}.meta.json`), JSON.stringify(meta));

        sendJson(res, 200, {
          ok: true,
          message: 'Dokumen pendukung berhasil diunggah.',
          data: {
            storagePath: `local-leave/${fileId}`,
            fileName: cleanName,
            fileSize: buffer.length,
            mimeType,
            downloadPath: `/api/attendance/leave-attachments/file/${fileId}?token=${encodeURIComponent(
              readToken
            )}`,
            uploadedAt: meta.uploadedAt,
          },
        });
        return true;
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/attendance/leave-attachments/')) {
        const rawFileId = decodeURIComponent(
          pathname.slice('/api/attendance/leave-attachments/'.length)
        );
        const fileId = safeFileId(rawFileId);
        if (!fileId) {
          sendJson(res, 404, { ok: false, code: 'NOT_FOUND', error: 'Dokumen tidak ditemukan.' });
          return true;
        }
        const metaPath = path.join(uploadsDir, `${fileId}.meta.json`);
        const dataPath = path.join(uploadsDir, `${fileId}.bin`);
        if (fs.existsSync(metaPath)) {
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
          if (meta.ownerUid !== uid) {
            throw new AttendanceEngineError(
              403,
              'FORBIDDEN',
              'Anda tidak memiliki izin menghapus file ini.'
            );
          }
          fs.unlinkSync(metaPath);
        }
        if (fs.existsSync(dataPath)) {
          fs.unlinkSync(dataPath);
        }
        sendJson(res, 200, { ok: true, message: 'Lampiran dihapus.' });
        return true;
      }

      sendJson(res, 404, {
        ok: false,
        code: 'ROUTE_NOT_FOUND',
        error: 'Endpoint presensi tidak ditemukan.',
      });
      return true;
    } catch (error) {
      if (error instanceof AttendanceEngineError) {
        sendJson(res, error.statusCode, {
          ok: false,
          code: error.code,
          error: error.message,
          ...(error.extra || {}),
        });
        return true;
      }

      console.error('[ATTENDANCE SERVER ERROR]', error);
      sendJson(res, 500, {
        ok: false,
        code: 'INTERNAL_ERROR',
        error: 'Terjadi kesalahan pada server presensi. Silakan coba beberapa saat lagi.',
      });
      return true;
    }
  };
};

/**
 * Menempelkan rute `/api/attendance/*` ke instance `http.Server` yang sudah ada (mis. paymentServer).
 * - Tugas: Menyimpan listener `request` yang ada, menggantinya dengan router yang memprioritaskan `/api/attendance`, lalu meneruskan rute lain ke listener lama.
 * - Mengurus: Event listener `request` pada `httpServer`.
 * - Berkaitan dengan: `createAttendanceRequestHandler` dan `start()` di `local-notification-backend/index.js`.
 */
const attachAttendanceRoutes = (httpServer, deps) => {
  const attendanceHandler = createAttendanceRequestHandler(deps);
  const existingListeners = httpServer.listeners('request').slice();
  httpServer.removeAllListeners('request');

  httpServer.on('request', async (req, res) => {
    const pathname = String(req.url || '').split('?')[0];
    if (pathname.startsWith('/api/attendance')) {
      const handled = await attendanceHandler(req, res);
      if (handled) return;
    }
    for (const listener of existingListeners) {
      listener.call(httpServer, req, res);
    }
  });

  return httpServer;
};

/**
 * Membuat instance `http.Server` mandiri khusus untuk endpoint presensi.
 * - Tugas: Membungkus `createAttendanceRequestHandler` ke dalam `http.createServer` dengan fallback 404 JSON.
 * - Mengurus: Siklus hidup server HTTP presensi standalone.
 * - Berkaitan dengan: `createAttendanceRequestHandler` dan `sendJson`.
 */
const createAttendanceHttpServer = (deps) => {
  const handler = createAttendanceRequestHandler(deps);
  return http.createServer(async (req, res) => {
    const handled = await handler(req, res);
    if (!handled) {
      sendJson(res, 404, { ok: false, code: 'NOT_FOUND', error: 'Not found' });
    }
  });
};

module.exports = {
  createAttendanceRequestHandler,
  attachAttendanceRoutes,
  createAttendanceHttpServer,
};
