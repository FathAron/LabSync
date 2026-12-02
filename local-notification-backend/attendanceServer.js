const http = require('http');
const { URL } = require('url');
const {
  AttendanceEngineError,
  closeSessionWithChallenge,
  createOrRefreshChallenge,
  createRateLimiter,
  submitAttendance,
  verifyAttendanceChallenge,
} = require('./attendanceEngine');

const MAX_BODY_BYTES = 64 * 1024;

const resolveCorsOrigin = () => {
  const configured = String(process.env.CORS_ALLOWED_ORIGIN || '').trim();
  return configured || '*';
};

const sendJson = (res, statusCode, payload) => {
  const allowOrigin = resolveCorsOrigin();
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store',
    ...(allowOrigin !== '*' ? { Vary: 'Origin' } : {}),
  });
  res.end(JSON.stringify(payload));
};

const readJsonBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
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

const getClientIp = (req) => {
  if (String(process.env.TRUST_PROXY || '').toLowerCase() === 'true') {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (forwarded) return forwarded;
  }
  return req.socket?.remoteAddress || 'unknown';
};

const createAttendanceRequestHandler = ({
  db,
  auth,
  rateLimiter = createRateLimiter(),
  nowProvider = () => Date.now(),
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
        const result = await createOrRefreshChallenge({
          db,
          uid,
          sessionId,
          startSession: false,
          forceRefreshQr: urlObj.searchParams.get('refreshQr') === 'true',
          regenerateManualCode: urlObj.searchParams.get('regenCode') === 'true',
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
