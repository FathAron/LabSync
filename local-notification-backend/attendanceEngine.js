const crypto = require('crypto');
const {
  DEFAULT_FINE_AMOUNT,
  DEFAULT_GRACE_PERIOD_MINUTES,
  evaluatePunctuality,
  resolveDefaultFineAmount,
} = require('./lateDetectionEngine');

const QR_TTL_MS = 60_000; // 60 detik masa berlaku QR dinamis
const QR_GRACE_OVERLAP_MS = 15_000; // Toleransi 15 detik saat rotasi QR otomatis
const MANUAL_CODE_TTL_MS = 5 * 60_000; // 5 menit masa berlaku kode 6 digit manual
const VERIFIED_INTENT_TTL_MS = 2 * 60_000; // Jendela konfirmasi 2 menit setelah verifikasi QR/kode
const MAX_INVALID_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 2 * 60_000;
const MAX_GPS_ACCURACY_METERS = 150;
const MAX_LOCATION_AGE_MS = 120_000;
const MAX_LOCATION_FUTURE_SKEW_MS = 60_000;
const EARTH_RADIUS_METERS = 6371000;

/**
 * Kelas error khusus domain presensi yang membawa HTTP status code, kode error, dan data tambahan.
 * - Tugas: Membungkus pesan error presensi beserta `statusCode`, `code`, dan `extra` untuk respons API yang terstruktur.
 * - Mengurus: Representasi error terstandar di seluruh engine dan server presensi.
 * - Berkaitan dengan: `attendanceEngine.js` dan `createAttendanceRequestHandler` di `attendanceServer.js`.
 */
class AttendanceEngineError extends Error {
  /**
   * Membuat instance `AttendanceEngineError`.
   * - Tugas: Menginisialisasi properti `name`, `statusCode`, `code`, dan `extra`.
   * - Mengurus: Payload metadata error HTTP.
   * - Berkaitan dengan: `AttendanceEngineError`.
   */
  constructor(statusCode, code, message, extra = {}) {
    super(message);
    this.name = 'AttendanceEngineError';
    this.statusCode = statusCode;
    this.code = code;
    this.extra = extra;
  }
}

/**
 * Menormalkan nilai input menjadi string huruf kecil tanpa spasi di tepi.
 * - Tugas: Mengonversi nilai menjadi string trim lowercase secara aman.
 * - Mengurus: Perbandingan role atau path string.
 * - Berkaitan dengan: `parseQrPayload`, `resolveAssistantAuthorization`, dan `resolveStudentEligibility`.
 */
const normalizeLower = (value) => String(value ?? '').trim().toLowerCase();

/**
 * Menormalkan kode atau nama kelas ke format standar huruf kapital.
 * - Tugas: Menghapus prefiks "KELAS " serta menyeragamkan format huruf tunggal (A-F), `IF-xx-x`, atau `LAB.`.
 * - Mengurus: String identitas kelas mahasiswa atau sesi.
 * - Berkaitan dengan: `isClassMatching`, `resolveAssistantAuthorization`, dan `notificationLogic.js`.
 */
const normalizeClassCode = (input) => {
  if (typeof input !== 'string') return '';
  let trimmed = input.trim().toUpperCase();
  if (!trimmed) return '';
  trimmed = trimmed.replace(/^(KELAS\s+)+/i, '').trim();
  if (/^[A-F]$/.test(trimmed)) return trimmed;
  if (/^IF-\d{2}-[A-Z0-9]+$/i.test(trimmed)) return trimmed;
  if (/^LAB\.?\s+/i.test(trimmed)) return trimmed;
  return trimmed;
};

/**
 * Memeriksa kecocokan antara kelas praktikan dan kelas target sesi.
 * - Tugas: Menormalkan kedua kode kelas menggunakan `normalizeClassCode` lalu membandingkannya.
 * - Mengurus: Validasi kesesuaian kelas mahasiswa dengan sesi praktikum.
 * - Berkaitan dengan: `normalizeClassCode` dan `resolveStudentEligibility`.
 */
const isClassMatching = (studentClass, sessionClass) => {
  const normStudent = normalizeClassCode(studentClass);
  const normSession = normalizeClassCode(sessionClass);
  if (!normStudent || !normSession) return false;
  return normStudent === normSession;
};

/**
 * Memformat epoch milidetik menjadi string waktu `HH:MM WIB`.
 * - Tugas: Menggeser waktu ke zona UTC+7 dan memformat jam serta menit dengan padding nol.
 * - Mengurus: Representasi waktu tampilan WIB pada catatan sesi dan presensi.
 * - Berkaitan dengan: `createOrRefreshChallenge`, `closeSessionWithChallenge`, `verifyAttendanceChallenge`, dan `submitAttendance`.
 */
const formatWibTime = (ms) => {
  const wibDate = new Date(ms + 7 * 60 * 60 * 1000);
  const hours = String(wibDate.getUTCHours()).padStart(2, '0');
  const minutes = String(wibDate.getUTCMinutes()).padStart(2, '0');
  return `${hours}:${minutes} WIB`;
};

/**
 * Membandingkan dua string token/kode secara aman terhadap timing attack.
 * - Tugas: Mengonversi kedua string ke Buffer UTF-8 dan membandingkannya dengan `crypto.timingSafeEqual`.
 * - Mengurus: Verifikasi `qrToken` dan `manualCode`.
 * - Berkaitan dengan: `resolveTargetChallengeAndValidate` di `attendanceEngine.js`.
 */
const timingSafeMatch = (expected, actual) => {
  if (typeof expected !== 'string' || typeof actual !== 'string') return false;
  if (!expected || !actual) return false;
  const bufA = Buffer.from(expected, 'utf8');
  const bufB = Buffer.from(actual, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Menghasilkan token QR acak yang aman secara kriptografis.
 * - Tugas: Membuat 24 byte acak dalam encoding `base64url`.
 * - Mengurus: Token dinamis untuk QR presensi.
 * - Berkaitan dengan: `createOrRefreshChallenge` dan `buildQrPayload`.
 */
const generateQrToken = () => crypto.randomBytes(24).toString('base64url');

/**
 * Menghasilkan kode presensi manual 6 digit yang tidak bentrok dengan sesi aktif lain.
 * - Tugas: Memilih angka acak 100000–999999 hingga 25 percobaan agar unik terhadap `excludedCodes`.
 * - Mengurus: Pembuatan `manualCode` unik per sesi aktif.
 * - Berkaitan dengan: `createOrRefreshChallenge` di `attendanceEngine.js`.
 */
const generateManualCode = (excludedCodes = new Set()) => {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const candidate = String(crypto.randomInt(100000, 1000000));
    if (!excludedCodes.has(candidate)) {
      return candidate;
    }
  }
  return String(crypto.randomInt(100000, 1000000));
};

/**
 * Membentuk string payload URI custom scheme untuk QR Code presensi LabSync.
 * - Tugas: Menggabungkan `sessionId` dan `qrToken` ke format `labsync://attendance?v=2&s=...&t=...`.
 * - Mengurus: Format payload QR Code yang dipindai aplikasi mobile.
 * - Berkaitan dengan: `formatChallengePayload` dan `parseQrPayload`.
 */
const buildQrPayload = (sessionId, qrToken) =>
  `labsync://attendance?v=2&s=${encodeURIComponent(sessionId)}&t=${encodeURIComponent(qrToken)}`;

/**
 * Mem-parsing string hasil pemindaian QR Code presensi (format URI custom scheme atau JSON).
 * - Tugas: Mengekstrak `sessionId` dan `qrToken` yang valid dari input QR, atau mengembalikan `null` jika tidak valid.
 * - Mengurus: Validasi format dan panjang payload QR.
 * - Berkaitan dengan: `buildQrPayload` dan `resolveTargetChallengeAndValidate`.
 */
const parseQrPayload = (rawInput) => {
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 1024) return null;

  // Format 1: URI custom scheme `labsync://attendance?v=2&s=...&t=...`
  if (trimmed.toLowerCase().startsWith('labsync://')) {
    try {
      const parsed = new URL(trimmed);
      const actionHost = normalizeLower(parsed.hostname);
      const actionPath = normalizeLower(parsed.pathname);
      if (actionHost !== 'attendance' && actionPath !== '/attendance') {
        return null;
      }
      const sessionId = String(parsed.searchParams.get('s') || parsed.searchParams.get('sessionId') || '').trim();
      const qrToken = String(parsed.searchParams.get('t') || parsed.searchParams.get('token') || '').trim();
      if (!sessionId || !qrToken || qrToken.length < 16) return null;
      return { sessionId, qrToken };
    } catch {
      return null;
    }
  }

  // Format 2: JSON payload
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      const sessionId = String(parsed?.s || parsed?.sessionId || '').trim();
      const qrToken = String(parsed?.t || parsed?.token || parsed?.qrToken || '').trim();
      if (!sessionId || !qrToken || qrToken.length < 16) return null;
      return { sessionId, qrToken };
    } catch {
      return null;
    }
  }

  return null;
};

/**
 * Menormalkan input kode manual presensi dan memastikan terdiri dari tepat 6 digit angka.
 * - Tugas: Menghapus spasi atau tanda hubung lalu memvalidasi pola `/^\d{6}$/`.
 * - Mengurus: Sanitasi input kode presensi manual dari praktikan.
 * - Berkaitan dengan: `resolveTargetChallengeAndValidate` di `attendanceEngine.js`.
 */
const normalizeManualCode = (rawCode) => {
  if (typeof rawCode !== 'string' && typeof rawCode !== 'number') return null;
  const cleaned = String(rawCode).replace(/[\s-]+/g, '').trim();
  if (!/^\d{6}$/.test(cleaned)) return null;
  return cleaned;
};

/**
 * Membuat rate limiter berbasis sliding window di memori untuk membatasi percobaan presensi gagal.
 * - Tugas: Menyediakan metode `assertAllowed`, `recordFailure`, dan `reset` per key (UID/IP).
 * - Mengurus: State percobaan gagal sementara di `Map` memori.
 * - Berkaitan dengan: `resolveTargetChallengeAndValidate` dan `createAttendanceRequestHandler` (`attendanceServer.js`).
 */
const createRateLimiter = ({
  maxAttempts = MAX_INVALID_ATTEMPTS,
  windowMs = ATTEMPT_WINDOW_MS,
} = {}) => {
  const buckets = new Map();

  /**
   * Membersihkan catatan timestamp percobaan yang sudah melewati jendela waktu `windowMs`.
   * - Tugas: Memfilter entry aktif untuk `key` dan menghapus bucket jika kosong.
   * - Mengurus: Kebersihan memori `buckets` rate limiter.
   * - Berkaitan dengan: `assertAllowed` dan `recordFailure` di `createRateLimiter`.
   */
  const pruneKey = (key, nowMs) => {
    const entries = buckets.get(key) || [];
    const active = entries.filter((ts) => nowMs - ts < windowMs);
    if (active.length === 0) {
      buckets.delete(key);
    } else {
      buckets.set(key, active);
    }
    return active;
  };

  return {
    /**
     * Memastikan key belum melebihi batas maksimal percobaan gagal dalam jendela waktu aktif.
     * - Tugas: Melempar `AttendanceEngineError` (429 RATE_LIMITED) beserta `retryAfterSeconds` jika batas tercapai.
     * - Mengurus: Penegakan batas percobaan per akun/IP.
     * - Berkaitan dengan: `resolveTargetChallengeAndValidate`.
     */
    assertAllowed(key, nowMs = Date.now()) {
      const active = pruneKey(key, nowMs);
      if (active.length >= maxAttempts) {
        const oldest = active[0];
        const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
        throw new AttendanceEngineError(
          429,
          'RATE_LIMITED',
          `Terlalu banyak percobaan kode presensi yang salah. Coba lagi dalam ${retryAfterSeconds} detik.`,
          { retryAfterSeconds }
        );
      }
    },
    /**
     * Mencatat satu percobaan gagal untuk `key` dan mengembalikan sisa percobaan yang tersedia.
     * - Tugas: Menambahkan timestamp kegagalan ke bucket lalu menghitung sisa kuota percobaan.
     * - Mengurus: Riwayat kegagalan per key di `buckets`.
     * - Berkaitan dengan: `resolveTargetChallengeAndValidate`.
     */
    recordFailure(key, nowMs = Date.now()) {
      const active = pruneKey(key, nowMs);
      active.push(nowMs);
      buckets.set(key, active);
      return Math.max(0, maxAttempts - active.length);
    },
    /**
     * Menghapus catatan percobaan gagal untuk `key` setelah verifikasi berhasil.
     * - Tugas: Menghapus entry `key` dari `buckets`.
     * - Mengurus: Reset status rate limit pengguna.
     * - Berkaitan dengan: `resolveTargetChallengeAndValidate`.
     */
    reset(key) {
      buckets.delete(key);
    },
  };
};

/**
 * Memeriksa apakah pengguna berwenang mengelola presensi sesi sebagai asisten.
 * - Tugas: Memverifikasi role `assistant` (aslab, asisten sesi, asisten laboratorium, atau asisten kelas terkait).
 * - Mengurus: Otorisasi akses asisten terhadap `sessions` dan `laboratories`.
 * - Berkaitan dengan: `createOrRefreshChallenge`, `getChallengeStatus`, `closeAttendanceWindow`, dan `closeSessionWithChallenge`.
 */
const resolveAssistantAuthorization = (uid, userData, sessionData, laboratoryData) => {
  if (!userData || normalizeLower(userData.role) !== 'assistant') {
    return false;
  }

  const subRole = normalizeLower(userData.assistantRole);
  if (subRole === 'aslab') {
    return true;
  }

  if (String(sessionData.assistantId || '').trim() === uid) {
    return true;
  }

  const labId = String(sessionData.laboratoryId || '').trim();
  const userAssignedLabIds = Array.isArray(userData.assignedLabIds)
    ? userData.assignedLabIds.map((id) => String(id).trim())
    : [];
  if (labId && userAssignedLabIds.includes(labId)) {
    return true;
  }

  const labAssistants = Array.isArray(laboratoryData?.assistantIds)
    ? laboratoryData.assistantIds.map((id) => String(id).trim())
    : [];
  if (uid && labAssistants.includes(uid)) {
    return true;
  }

  const sessionClassCandidates = [
    sessionData.targetClassCode,
    sessionData.groupCode,
    sessionData.mainClass,
    sessionData.className,
    sessionData.class,
  ]
    .map((item) => normalizeClassCode(item))
    .filter(Boolean);

  const userAssignedClasses = Array.isArray(userData.assignedClasses)
    ? userData.assignedClasses.map((item) => normalizeClassCode(item)).filter(Boolean)
    : [];

  return sessionClassCandidates.some((cls) => userAssignedClasses.includes(cls));
};

/**
 * Memeriksa apakah praktikan memenuhi syarat untuk mengikuti presensi pada sesi tertentu.
 * - Tugas: Memverifikasi role `student`/`praktikan` serta keanggotaan pada laboratorium, kelas, atau kode kelas target sesi.
 * - Mengurus: Otorisasi kelayakan praktikan terhadap sesi praktikum.
 * - Berkaitan dengan: `verifyAttendanceChallenge` dan `submitAttendance`.
 */
const resolveStudentEligibility = (uid, userData, sessionData, laboratoryData, classData) => {
  if (!userData) return false;
  const role = normalizeLower(userData.role);
  if (role && role !== 'student' && role !== 'praktikan') {
    return false;
  }

  const labStudents = Array.isArray(laboratoryData?.studentIds)
    ? laboratoryData.studentIds.map((id) => String(id).trim())
    : [];
  if (labStudents.includes(uid)) {
    return true;
  }

  const classStudents = Array.isArray(classData?.studentIds)
    ? classData.studentIds.map((id) => String(id).trim())
    : [];
  if (classStudents.includes(uid)) {
    return true;
  }

  const studentClassCandidates = [
    userData.classCode,
    userData.className,
    userData.class,
  ].filter(Boolean);

  const sessionClassCandidates = [
    sessionData.targetClassCode,
    sessionData.targetClassName,
    sessionData.groupCode,
    sessionData.mainClass,
    sessionData.className,
    sessionData.class,
  ].filter(Boolean);

  if (sessionClassCandidates.length === 0) {
    return true;
  }

  return studentClassCandidates.some((sc) =>
    sessionClassCandidates.some((tc) => isClassMatching(sc, tc))
  );
};

/**
 * Menentukan kebijakan grace period dan nominal denda yang berlaku untuk suatu sesi.
 * - Tugas: Mengambil `gracePeriodMinutes` dan `fineAmount` dengan prioritas dari `sessionData`, lalu `labData`, lalu nilai default.
 * - Mengurus: Konfigurasi aturan keterlambatan dan denda sesi.
 * - Berkaitan dengan: `sanitizeSessionSummary`, `verifyAttendanceChallenge`, `submitAttendance`, dan `lateDetectionEngine.js`.
 */
const resolveEffectivePolicy = (sessionData, labData) => {
  const gracePeriodMinutes =
    typeof sessionData?.gracePeriodMinutes === 'number' &&
    Number.isFinite(sessionData.gracePeriodMinutes) &&
    sessionData.gracePeriodMinutes >= 0
      ? sessionData.gracePeriodMinutes
      : typeof labData?.gracePeriodMinutes === 'number' &&
          Number.isFinite(labData.gracePeriodMinutes) &&
          labData.gracePeriodMinutes >= 0
        ? labData.gracePeriodMinutes
        : DEFAULT_GRACE_PERIOD_MINUTES;

  const fineAmount =
    typeof sessionData?.fineAmount === 'number' &&
    Number.isFinite(sessionData.fineAmount) &&
    sessionData.fineAmount > 0
      ? Math.round(sessionData.fineAmount)
      : typeof labData?.fineAmount === 'number' &&
          Number.isFinite(labData.fineAmount) &&
          labData.fineAmount > 0
        ? Math.round(labData.fineAmount)
        : typeof resolveDefaultFineAmount === 'function'
          ? resolveDefaultFineAmount()
          : DEFAULT_FINE_AMOUNT;

  return { gracePeriodMinutes, fineAmount };
};

/**
 * Menyusun ringkasan data sesi praktikum yang aman untuk dikirim ke klien.
 * - Tugas: Menormalkan field metadata sesi, nama laboratorium, status, waktu buka/tutup, dan `gracePeriodMinutes`.
 * - Mengurus: Format objek `session` pada respons API presensi.
 * - Berkaitan dengan: `formatChallengePayload`, `getChallengeStatus`, `closeAttendanceWindow`, `verifyAttendanceChallenge`, dan `submitAttendance`.
 */
const sanitizeSessionSummary = (sessionId, sessionData, labData) => ({
  id: sessionId,
  courseName: String(sessionData.courseName || 'Praktikum'),
  courseCode: String(sessionData.courseCode || ''),
  moduleCode: String(sessionData.moduleCode || ''),
  moduleTitle: String(sessionData.moduleTitle || ''),
  className: String(sessionData.className || sessionData.targetClassCode || ''),
  laboratoryId: String(sessionData.laboratoryId || ''),
  laboratoryName: String(
    labData?.name || sessionData.laboratoryName || sessionData.room || 'Laboratorium'
  ),
  room: String(sessionData.room || labData?.roomNumber || ''),
  assistantId: String(sessionData.assistantId || ''),
  assistantName: String(sessionData.assistantName || 'Asisten Praktikum'),
  date: String(sessionData.date || ''),
  day: String(sessionData.day || ''),
  startTime: String(sessionData.startTime || ''),
  endTime: String(sessionData.endTime || ''),
  time: String(sessionData.time || ''),
  totalStudents: Number(sessionData.totalStudents || 0),
  status: String(sessionData.status || 'PENDING').toUpperCase(),
  attendanceOpen: sessionData.attendanceOpen === true,
  openedAt: sessionData.openedAt || null,
  closedAt: sessionData.closedAt || null,
  gracePeriodMinutes: resolveEffectivePolicy(sessionData, labData).gracePeriodMinutes,
});

/**
 * Memastikan sesi praktikum sedang dalam status `ACTIVE` dan presensi dalam keadaan terbuka.
 * - Tugas: Melempar `AttendanceEngineError` (409) jika sesi `CLOSED`, belum `ACTIVE`, atau `attendanceOpen !== true`.
 * - Mengurus: Validasi state sesi sebelum verifikasi atau submit presensi.
 * - Berkaitan dengan: `verifyAttendanceChallenge` dan `submitAttendance`.
 */
const assertSessionAllowsAttendance = (sessionData) => {
  const status = String(sessionData?.status || 'PENDING').toUpperCase();
  if (status === 'CLOSED') {
    throw new AttendanceEngineError(
      409,
      'SESSION_CLOSED',
      'Sesi praktikum telah ditutup. Presensi tidak lagi diterima.'
    );
  }
  if (status !== 'ACTIVE') {
    throw new AttendanceEngineError(
      409,
      'SESSION_NOT_ACTIVE',
      'Sesi praktikum belum aktif. Tunggu Asprak membuka sesi.'
    );
  }
  if (sessionData?.attendanceOpen !== true) {
    throw new AttendanceEngineError(
      409,
      'ATTENDANCE_NOT_OPEN',
      'Presensi belum dibuka oleh Asprak. Tunggu hingga Asprak membuka QR Code atau kode presensi.'
    );
  }
};

/**
 * Memformat payload challenge QR dan kode manual beserta sisa TTL dan ringkasan monitoring.
 * - Tugas: Menghitung sisa detik kedaluwarsa QR/kode manual serta membungkus data challenge dan sesi untuk UI asisten.
 * - Mengurus: Struktur respons API challenge presensi.
 * - Berkaitan dengan: `createOrRefreshChallenge` dan `getChallengeStatus`.
 */
const formatChallengePayload = ({
  sessionId,
  challenge,
  sessionData,
  labData,
  monitoring,
  nowMs,
}) => ({
  sessionId,
  attendanceOpen: sessionData?.attendanceOpen === true && challenge?.status === 'ACTIVE',
  qrPayload: buildQrPayload(sessionId, challenge.qrToken),
  qrExpiresAt: challenge.qrExpiresAt,
  qrTtlSeconds: Math.max(0, Math.ceil((challenge.qrExpiresAtMs - nowMs) / 1000)),
  qrDurationSeconds: Math.round(QR_TTL_MS / 1000),
  manualCode: challenge.manualCode,
  manualExpiresAt: challenge.manualExpiresAt,
  manualTtlSeconds: Math.max(
    0,
    Math.ceil((challenge.manualExpiresAtMs - nowMs) / 1000)
  ),
  manualDurationSeconds: Math.round(MANUAL_CODE_TTL_MS / 1000),
  serverNow: new Date(nowMs).toISOString(),
  session: sanitizeSessionSummary(sessionId, sessionData, labData),
  monitoring,
});

/**
 * Membangun ringkasan statistik kehadiran dan daftar hadir terbaru untuk satu sesi praktikum.
 * - Tugas: Mengambil data `attendance` dan `leaveRequests` (`APPROVED`) dari Firestore lalu menghitung jumlah tepat waktu, terlambat, izin, dan tidak hadir.
 * - Mengurus: Pembacaan koleksi Firestore `attendance` dan `leaveRequests`.
 * - Berkaitan dengan: `createOrRefreshChallenge`, `getChallengeStatus`, `closeAttendanceWindow`, dan `submitAttendance`.
 */
const buildMonitoringSummary = async ({ db, sessionId, sessionData }) => {
  const [attendanceSnap, leaveSnap] = await Promise.all([
    db.collection('attendance').where('sessionId', '==', sessionId).get(),
    db
      .collection('leaveRequests')
      .where('sessionId', '==', sessionId)
      .where('status', '==', 'APPROVED')
      .get(),
  ]);

  let onTimeCount = 0;
  let lateCount = 0;
  let excusedFromAttendance = 0;
  const attendedStudentIds = new Set();

  const records = attendanceSnap.docs.map((docSnap) => {
    const data = docSnap.data() || {};
    if (data.studentId) attendedStudentIds.add(String(data.studentId));
    const punctuality = String(data.attendanceStatus || 'ON_TIME').toUpperCase();
    if (data.status === 'EXCUSED' || punctuality === 'EXCUSED') {
      excusedFromAttendance += 1;
    } else if (punctuality === 'LATE') {
      lateCount += 1;
    } else {
      onTimeCount += 1;
    }
    return {
      id: docSnap.id,
      studentId: String(data.studentId || ''),
      studentName: String(data.studentName || 'Praktikan'),
      studentNim: String(data.studentNim || ''),
      className: String(data.className || ''),
      attendedAt: String(data.attendedAt || ''),
      timestamp: String(data.timestamp || ''),
      attendanceStatus: punctuality,
      lateMinutes: Number(data.lateMinutes || 0),
      verificationMethod: String(data.verificationMethod || 'QR'),
    };
  });

  records.sort((a, b) => Date.parse(b.timestamp || 0) - Date.parse(a.timestamp || 0));

  let uniqueApprovedLeaveExtras = 0;
  leaveSnap.docs.forEach((docSnap) => {
    const sid = String(docSnap.get('studentId') || '');
    if (sid && !attendedStudentIds.has(sid)) {
      uniqueApprovedLeaveExtras += 1;
    }
  });

  const presentCount = onTimeCount + lateCount;
  const excusedCount = excusedFromAttendance + uniqueApprovedLeaveExtras;
  const totalStudents = Math.max(0, Number(sessionData.totalStudents || 0));
  const absentCount = Math.max(0, totalStudents - presentCount - excusedCount);

  return {
    totalStudents,
    presentCount,
    onTimeCount,
    lateCount,
    excusedCount,
    absentCount,
    recentAttendees: records.slice(0, 15),
  };
};

/**
 * Membuat baru atau merotasi challenge QR Code dan kode manual 6 digit untuk sesi praktikum.
 * - Tugas: Memvalidasi otorisasi asisten, mengaktifkan sesi/presensi bila diminta, merotasi `qrToken` (dengan grace overlap opsional) dan `manualCode` unik di transaksi Firestore.
 * - Mengurus: Koleksi Firestore `attendanceChallenges`, `sessions`, `users`, dan `laboratories`.
 * - Berkaitan dengan: Endpoint `GET/POST /api/attendance/challenge` di `attendanceServer.js` dan layar QR asisten.
 */
const createOrRefreshChallenge = async ({
  db,
  uid,
  sessionId,
  startSession = false,
  forceRefreshQr = false,
  regenerateManualCode = false,
  invalidatePreviousQr = false,
  nowMs = Date.now(),
}) => {
  const cleanSessionId = String(sessionId || '').trim();
  if (!cleanSessionId) {
    throw new AttendanceEngineError(400, 'VALIDATION_ERROR', 'ID sesi praktikum wajib disertakan.');
  }

  // Kumpulkan kode manual aktif dari sesi lain agar tidak bentrok
  const activeChallengesSnap = await db
    .collection('attendanceChallenges')
    .where('status', '==', 'ACTIVE')
    .get();
  const usedManualCodes = new Set();
  activeChallengesSnap.docs.forEach((docSnap) => {
    if (docSnap.id === cleanSessionId) return;
    const data = docSnap.data() || {};
    if (data.manualCode && Number(data.manualExpiresAtMs || 0) > nowMs) {
      usedManualCodes.add(String(data.manualCode));
    }
  });

  const userRef = db.collection('users').doc(uid);
  const sessionRef = db.collection('sessions').doc(cleanSessionId);
  const challengeRef = db.collection('attendanceChallenges').doc(cleanSessionId);

  const txResult = await db.runTransaction(async (tx) => {
    const [userSnap, sessionSnap, challengeSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(sessionRef),
      tx.get(challengeRef),
    ]);

    if (!userSnap.exists) {
      throw new AttendanceEngineError(403, 'FORBIDDEN', 'Profil pengguna tidak ditemukan.');
    }

    if (!sessionSnap.exists) {
      throw new AttendanceEngineError(404, 'NOT_FOUND', 'Sesi praktikum tidak ditemukan.');
    }

    const userData = userSnap.data() || {};
    const sessionData = sessionSnap.data() || {};

    let labData = null;
    const labId = String(sessionData.laboratoryId || '').trim();
    if (labId) {
      const labSnap = await tx.get(db.collection('laboratories').doc(labId));
      if (labSnap.exists) labData = labSnap.data() || null;
    }

    if (!resolveAssistantAuthorization(uid, userData, sessionData, labData)) {
      throw new AttendanceEngineError(
        403,
        'FORBIDDEN',
        'Hanya asisten yang ditugaskan pada sesi atau laboratorium ini yang dapat mengelola QR presensi.'
      );
    }

    const currentStatus = String(sessionData.status || 'PENDING').toUpperCase();
    if (currentStatus === 'CLOSED') {
      throw new AttendanceEngineError(
        409,
        'SESSION_CLOSED',
        'Sesi praktikum telah ditutup. Tidak dapat membuat kode presensi baru.'
      );
    }

    const nowIso = new Date(nowMs).toISOString();
    let updatedSessionData = { ...sessionData };

    if (currentStatus === 'PENDING') {
      if (!startSession) {
        throw new AttendanceEngineError(
          409,
          'SESSION_NOT_ACTIVE',
          'Sesi praktikum belum dimulai. Klik "Buka Sesi" terlebih dahulu sebelum membuka presensi.'
        );
      }

      const openedAt = formatWibTime(nowMs);
      updatedSessionData = {
        ...sessionData,
        status: 'ACTIVE',
        attendanceOpen: true,
        openedAt,
        updatedAt: nowIso,
        lastActivityAt: nowIso,
      };
      tx.update(sessionRef, {
        status: 'ACTIVE',
        attendanceOpen: true,
        openedAt,
        updatedAt: nowIso,
        lastActivityAt: nowIso,
      });
    } else if (sessionData.attendanceOpen !== true) {
      updatedSessionData = {
        ...sessionData,
        attendanceOpen: true,
        updatedAt: nowIso,
        lastActivityAt: nowIso,
      };
      tx.update(sessionRef, {
        attendanceOpen: true,
        updatedAt: nowIso,
        lastActivityAt: nowIso,
      });
    }

    const existing = challengeSnap.exists ? challengeSnap.data() || {} : null;
    const existingActive = existing && existing.status === 'ACTIVE';

    const shouldRotateQr =
      !existingActive ||
      forceRefreshQr ||
      !existing.qrToken ||
      nowMs >= Number(existing.qrExpiresAtMs || 0);

    const shouldRegenManual =
      !existingActive ||
      regenerateManualCode ||
      !existing.manualCode ||
      nowMs >= Number(existing.manualExpiresAtMs || 0);

    let qrToken = existing?.qrToken || '';
    let qrExpiresAtMs = Number(existing?.qrExpiresAtMs || 0);
    let previousQrToken = existing?.previousQrToken || null;
    let previousQrExpiresAtMs = Number(existing?.previousQrExpiresAtMs || 0);

    if (shouldRotateQr) {
      if (
        !invalidatePreviousQr &&
        existingActive &&
        existing.qrToken &&
        nowMs <= Number(existing.qrExpiresAtMs || 0) + 5_000
      ) {
        previousQrToken = existing.qrToken;
        previousQrExpiresAtMs = nowMs + QR_GRACE_OVERLAP_MS;
      } else if (invalidatePreviousQr || !existingActive) {
        previousQrToken = null;
        previousQrExpiresAtMs = 0;
      }
      qrToken = generateQrToken();
      qrExpiresAtMs = nowMs + QR_TTL_MS;
    }

    let manualCode = existing?.manualCode || '';
    let manualExpiresAtMs = Number(existing?.manualExpiresAtMs || 0);
    if (shouldRegenManual) {
      manualCode = generateManualCode(usedManualCodes);
      manualExpiresAtMs = nowMs + MANUAL_CODE_TTL_MS;
    }

    const challengeDoc = {
      sessionId: cleanSessionId,
      status: 'ACTIVE',
      qrToken,
      qrExpiresAtMs,
      qrExpiresAt: new Date(qrExpiresAtMs).toISOString(),
      previousQrToken,
      previousQrExpiresAtMs,
      manualCode,
      manualExpiresAtMs,
      manualExpiresAt: new Date(manualExpiresAtMs).toISOString(),
      createdBy: existing?.createdBy || uid,
      updatedBy: uid,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    tx.set(challengeRef, challengeDoc);

    return {
      challenge: challengeDoc,
      sessionData: updatedSessionData,
      labData,
    };
  });

  const monitoring = await buildMonitoringSummary({
    db,
    sessionId: cleanSessionId,
    sessionData: txResult.sessionData,
  });

  return formatChallengePayload({
    sessionId: cleanSessionId,
    challenge: txResult.challenge,
    sessionData: txResult.sessionData,
    labData: txResult.labData,
    monitoring,
    nowMs,
  });
};

/**
 * Mengambil status challenge presensi dan ringkasan monitoring sesi terkini untuk asisten.
 * - Tugas: Memvalidasi otorisasi asisten, membaca dokumen sesi dan challenge, lalu mengembalikan payload challenge aktif atau status tertutup.
 * - Mengurus: Pembacaan koleksi Firestore `users`, `sessions`, `attendanceChallenges`, dan `laboratories`.
 * - Berkaitan dengan: Endpoint `GET /api/attendance/challenge/:sessionId` di `attendanceServer.js`.
 */
const getChallengeStatus = async ({
  db,
  uid,
  sessionId,
  nowMs = Date.now(),
}) => {
  const cleanSessionId = String(sessionId || '').trim();
  if (!cleanSessionId) {
    throw new AttendanceEngineError(400, 'VALIDATION_ERROR', 'ID sesi praktikum wajib disertakan.');
  }

  const [userSnap, sessionSnap, challengeSnap] = await Promise.all([
    db.collection('users').doc(uid).get(),
    db.collection('sessions').doc(cleanSessionId).get(),
    db.collection('attendanceChallenges').doc(cleanSessionId).get(),
  ]);

  if (!userSnap.exists) {
    throw new AttendanceEngineError(403, 'FORBIDDEN', 'Profil pengguna tidak ditemukan.');
  }
  if (!sessionSnap.exists) {
    throw new AttendanceEngineError(404, 'NOT_FOUND', 'Sesi praktikum tidak ditemukan.');
  }

  const userData = userSnap.data() || {};
  const sessionData = sessionSnap.data() || {};

  let labData = null;
  const labId = String(sessionData.laboratoryId || '').trim();
  if (labId) {
    const labSnap = await db.collection('laboratories').doc(labId).get();
    if (labSnap.exists) labData = labSnap.data() || null;
  }

  if (!resolveAssistantAuthorization(uid, userData, sessionData, labData)) {
    throw new AttendanceEngineError(
      403,
      'FORBIDDEN',
      'Hanya asisten yang ditugaskan pada sesi atau laboratorium ini yang dapat melihat status presensi.'
    );
  }

  const monitoring = await buildMonitoringSummary({
    db,
    sessionId: cleanSessionId,
    sessionData,
  });

  const challengeData = challengeSnap.exists ? challengeSnap.data() || {} : null;
  const isAttendanceOpen =
    String(sessionData.status || '').toUpperCase() === 'ACTIVE' &&
    sessionData.attendanceOpen === true &&
    challengeData?.status === 'ACTIVE';

  if (isAttendanceOpen && challengeData) {
    return formatChallengePayload({
      sessionId: cleanSessionId,
      challenge: challengeData,
      sessionData,
      labData,
      monitoring,
      nowMs,
    });
  }

  return {
    sessionId: cleanSessionId,
    attendanceOpen: false,
    challenge: null,
    serverNow: new Date(nowMs).toISOString(),
    session: sanitizeSessionSummary(cleanSessionId, sessionData, labData),
    monitoring,
  };
};

/**
 * Menutup sementara jendela presensi sesi tanpa menutup keseluruhan sesi praktikum.
 * - Tugas: Mengatur `attendanceOpen: false` pada `sessions` dan menjeda (`PAUSED`) serta mengkedaluwarsakan token pada `attendanceChallenges`.
 * - Mengurus: Transaksi Firestore pada koleksi `sessions` dan `attendanceChallenges`.
 * - Berkaitan dengan: Endpoint `POST /api/attendance/challenge/close` di `attendanceServer.js`.
 */
const closeAttendanceWindow = async ({
  db,
  uid,
  sessionId,
  nowMs = Date.now(),
}) => {
  const cleanSessionId = String(sessionId || '').trim();
  if (!cleanSessionId) {
    throw new AttendanceEngineError(400, 'VALIDATION_ERROR', 'ID sesi praktikum wajib diisi.');
  }

  const userRef = db.collection('users').doc(uid);
  const sessionRef = db.collection('sessions').doc(cleanSessionId);
  const challengeRef = db.collection('attendanceChallenges').doc(cleanSessionId);

  const txResult = await db.runTransaction(async (tx) => {
    const [userSnap, sessionSnap, challengeSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(sessionRef),
      tx.get(challengeRef),
    ]);

    if (!userSnap.exists) {
      throw new AttendanceEngineError(403, 'FORBIDDEN', 'Profil pengguna tidak ditemukan.');
    }
    if (!sessionSnap.exists) {
      throw new AttendanceEngineError(404, 'NOT_FOUND', 'Sesi praktikum tidak ditemukan.');
    }

    const userData = userSnap.data() || {};
    const sessionData = sessionSnap.data() || {};

    let labData = null;
    const labId = String(sessionData.laboratoryId || '').trim();
    if (labId) {
      const labSnap = await tx.get(db.collection('laboratories').doc(labId));
      if (labSnap.exists) labData = labSnap.data() || null;
    }

    if (!resolveAssistantAuthorization(uid, userData, sessionData, labData)) {
      throw new AttendanceEngineError(
        403,
        'FORBIDDEN',
        'Anda tidak memiliki izin untuk menutup presensi sesi ini.'
      );
    }

    const nowIso = new Date(nowMs).toISOString();
    const updatedSession = {
      ...sessionData,
      attendanceOpen: false,
      updatedAt: nowIso,
      lastActivityAt: nowIso,
    };

    tx.update(sessionRef, {
      attendanceOpen: false,
      updatedAt: nowIso,
      lastActivityAt: nowIso,
    });

    if (challengeSnap.exists) {
      tx.update(challengeRef, {
        status: 'PAUSED',
        qrExpiresAtMs: nowMs,
        previousQrToken: null,
        previousQrExpiresAtMs: 0,
        manualExpiresAtMs: nowMs,
        pausedAt: nowIso,
        updatedAt: nowIso,
      });
    }

    return { sessionData: updatedSession, labData };
  });

  const monitoring = await buildMonitoringSummary({
    db,
    sessionId: cleanSessionId,
    sessionData: txResult.sessionData,
  });

  return {
    sessionId: cleanSessionId,
    attendanceOpen: false,
    session: sanitizeSessionSummary(cleanSessionId, txResult.sessionData, txResult.labData),
    monitoring,
    serverNow: new Date(nowMs).toISOString(),
  };
};

/**
 * Menutup sesi praktikum secara permanen beserta challenge presensinya.
 * - Tugas: Mengubah status `sessions` dan `attendanceChallenges` menjadi `CLOSED` serta menghentikan seluruh token/kode aktif.
 * - Mengurus: Transaksi Firestore pada koleksi `sessions` dan `attendanceChallenges`.
 * - Berkaitan dengan: Endpoint `POST /api/attendance/session/close` di `attendanceServer.js`.
 */
const closeSessionWithChallenge = async ({
  db,
  uid,
  sessionId,
  nowMs = Date.now(),
}) => {
  const cleanSessionId = String(sessionId || '').trim();
  if (!cleanSessionId) {
    throw new AttendanceEngineError(400, 'VALIDATION_ERROR', 'ID sesi praktikum wajib diisi.');
  }

  const userRef = db.collection('users').doc(uid);
  const sessionRef = db.collection('sessions').doc(cleanSessionId);
  const challengeRef = db.collection('attendanceChallenges').doc(cleanSessionId);

  await db.runTransaction(async (tx) => {
    const [userSnap, sessionSnap, challengeSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(sessionRef),
      tx.get(challengeRef),
    ]);

    if (!userSnap.exists) {
      throw new AttendanceEngineError(403, 'FORBIDDEN', 'Profil pengguna tidak ditemukan.');
    }
    if (!sessionSnap.exists) {
      throw new AttendanceEngineError(404, 'NOT_FOUND', 'Sesi praktikum tidak ditemukan.');
    }

    const userData = userSnap.data() || {};
    const sessionData = sessionSnap.data() || {};

    let labData = null;
    const labId = String(sessionData.laboratoryId || '').trim();
    if (labId) {
      const labSnap = await tx.get(db.collection('laboratories').doc(labId));
      if (labSnap.exists) labData = labSnap.data() || null;
    }

    if (!resolveAssistantAuthorization(uid, userData, sessionData, labData)) {
      throw new AttendanceEngineError(
        403,
        'FORBIDDEN',
        'Anda tidak memiliki izin untuk menutup sesi praktikum ini.'
      );
    }

    const nowIso = new Date(nowMs).toISOString();
    const closedAt = formatWibTime(nowMs);

    if (String(sessionData.status || '').toUpperCase() === 'ACTIVE') {
      tx.update(sessionRef, {
        status: 'CLOSED',
        attendanceOpen: false,
        closedAt,
        updatedAt: nowIso,
        lastActivityAt: nowIso,
      });
    } else if (sessionData.attendanceOpen === true) {
      tx.update(sessionRef, {
        attendanceOpen: false,
        updatedAt: nowIso,
        lastActivityAt: nowIso,
      });
    }

    if (challengeSnap.exists) {
      tx.update(challengeRef, {
        status: 'CLOSED',
        qrExpiresAtMs: nowMs,
        previousQrToken: null,
        previousQrExpiresAtMs: 0,
        manualExpiresAtMs: nowMs,
        closedAt: nowIso,
        updatedAt: nowIso,
      });
    }
  });

  return {
    sessionId: cleanSessionId,
    status: 'CLOSED',
    closedAt: formatWibTime(nowMs),
  };
};

/**
 * Menemukan challenge presensi target dan memvalidasi kredensial QR Code atau kode manual 6 digit.
 * - Tugas: Memeriksa rate limit, mem-parsing QR atau kode manual, mengambil dokumen `attendanceChallenges`, memeriksa intent terverifikasi bila diizinkan, serta memverifikasi token/kode dan masa berlakunya.
 * - Mengurus: Pembacaan koleksi `attendanceChallenges` dan subkoleksi `verifiedStudents`, serta state `rateLimiter`.
 * - Berkaitan dengan: `verifyAttendanceChallenge` dan `submitAttendance` di `attendanceEngine.js`.
 */
const resolveTargetChallengeAndValidate = async ({
  db,
  rateLimiter,
  uid,
  clientIp,
  method,
  qrData,
  qrToken,
  manualCode,
  sessionId,
  nowMs,
  allowVerifiedIntent = false,
}) => {
  const normalizedMethod = String(method || '').trim().toUpperCase();
  const limitKey = `${uid}:${clientIp || 'unknown'}`;
  const accountLimitKey = `uid:${uid}`;

  /**
   * Memastikan jumlah percobaan gagal akun dan IP belum melampaui batas rate limiter.
   * - Tugas: Memanggil `rateLimiter.assertAllowed` untuk key akun dan kombinasi akun+IP.
   * - Mengurus: Penegakan batas percobaan presensi.
   * - Berkaitan dengan: `createRateLimiter` dan `resolveTargetChallengeAndValidate`.
   */
  const assertWithinAttemptLimit = () => {
    if (!rateLimiter) return;
    rateLimiter.assertAllowed(accountLimitKey, nowMs);
    rateLimiter.assertAllowed(limitKey, nowMs);
  };

  /**
   * Mencatat kegagalan validasi QR/kode ke rate limiter dan mengembalikan sisa percobaan terkecil.
   * - Tugas: Memanggil `rateLimiter.recordFailure` untuk key akun dan kombinasi akun+IP.
   * - Mengurus: Pelacakan percobaan gagal pada `rateLimiter`.
   * - Berkaitan dengan: `createRateLimiter` dan `resolveTargetChallengeAndValidate`.
   */
  const recordFailedAttempt = () => {
    if (!rateLimiter) return MAX_INVALID_ATTEMPTS;
    const accountRemaining = rateLimiter.recordFailure(accountLimitKey, nowMs);
    const ipRemaining = rateLimiter.recordFailure(limitKey, nowMs);
    return Math.min(accountRemaining, ipRemaining);
  };

  let targetSessionId = String(sessionId || '').trim();
  let suppliedQrToken = String(qrToken || '').trim();
  let suppliedManualCode = null;

  if (normalizedMethod === 'QR') {
    assertWithinAttemptLimit();
    if (qrData) {
      const parsed = parseQrPayload(qrData);
      if (!parsed) {
        recordFailedAttempt();
        throw new AttendanceEngineError(
          400,
          'INVALID_QR_FORMAT',
          'QR Code bukan format presensi LabSync yang valid.'
        );
      }
      if (targetSessionId && targetSessionId !== parsed.sessionId) {
        recordFailedAttempt();
        throw new AttendanceEngineError(
          403,
          'TOKEN_SESSION_MISMATCH',
          'QR Code ini tidak cocok dengan sesi praktikum yang dipilih.'
        );
      }
      targetSessionId = parsed.sessionId;
      suppliedQrToken = parsed.qrToken;
    }

    if (!targetSessionId || !suppliedQrToken) {
      recordFailedAttempt();
      throw new AttendanceEngineError(
        400,
        'INVALID_QR_FORMAT',
        'Data QR presensi tidak lengkap. Silakan pindai ulang QR Code dari Asprak.'
      );
    }
  } else if (normalizedMethod === 'MANUAL_CODE' || normalizedMethod === 'MANUAL') {
    assertWithinAttemptLimit();

    suppliedManualCode = normalizeManualCode(manualCode);
    if (!suppliedManualCode) {
      throw new AttendanceEngineError(
        400,
        'VALIDATION_ERROR',
        'Masukkan kode presensi 6 digit angka dengan benar.'
      );
    }
  } else {
    throw new AttendanceEngineError(
      400,
      'VALIDATION_ERROR',
      'Metode presensi harus berupa QR atau kode manual 6 digit.'
    );
  }

  let challengeSnap = null;

  if (targetSessionId) {
    challengeSnap = await db.collection('attendanceChallenges').doc(targetSessionId).get();
  } else if (suppliedManualCode) {
    const querySnap = await db
      .collection('attendanceChallenges')
      .where('manualCode', '==', suppliedManualCode)
      .where('status', '==', 'ACTIVE')
      .limit(2)
      .get();

    if (querySnap.empty) {
      recordFailedAttempt();
      throw new AttendanceEngineError(
        404,
        'INVALID_CODE',
        'Kode presensi tidak ditemukan atau sudah tidak berlaku. Minta kode terbaru kepada Asprak.'
      );
    }

    challengeSnap = querySnap.docs[0];
    targetSessionId = challengeSnap.id;
  }

  if (!challengeSnap || !challengeSnap.exists) {
    if (suppliedManualCode) {
      recordFailedAttempt();
    }
    throw new AttendanceEngineError(
      404,
      'CHALLENGE_NOT_FOUND',
      'QR atau kode presensi untuk sesi ini belum tersedia atau telah kedaluwarsa.'
    );
  }

  const challengeData = challengeSnap.data() || {};
  if (challengeData.sessionId && String(challengeData.sessionId) !== targetSessionId) {
    throw new AttendanceEngineError(
      403,
      'TOKEN_SESSION_MISMATCH',
      'Token presensi tidak valid untuk sesi praktikum ini.'
    );
  }

  // Periksa status challenge & verifikasi kredensial
  if (challengeData.status === 'PAUSED') {
    throw new AttendanceEngineError(
      409,
      'ATTENDANCE_NOT_OPEN',
      'Presensi sedang ditutup oleh Asprak. Tunggu hingga Asprak membuka QR Code atau kode presensi.'
    );
  }
  if (challengeData.status !== 'ACTIVE') {
    throw new AttendanceEngineError(
      409,
      'SESSION_CLOSED',
      'Sesi presensi telah ditutup oleh asisten.'
    );
  }

  let verifiedViaIntent = false;
  if (allowVerifiedIntent) {
    const intentSnap = await db
      .collection('attendanceChallenges')
      .doc(targetSessionId)
      .collection('verifiedStudents')
      .doc(uid)
      .get();

    if (intentSnap.exists) {
      const intent = intentSnap.data() || {};
      if (
        Number(intent.expiresAtMs || 0) >= nowMs &&
        intent.method === (normalizedMethod === 'QR' ? 'QR' : 'MANUAL_CODE')
      ) {
        verifiedViaIntent = true;
      }
    }
  }

  if (!verifiedViaIntent) {
    if (normalizedMethod === 'QR') {
      const matchesCurrent = timingSafeMatch(challengeData.qrToken, suppliedQrToken);
      const matchesPrevious = timingSafeMatch(challengeData.previousQrToken, suppliedQrToken);

      if (!matchesCurrent && !matchesPrevious) {
        recordFailedAttempt();
        throw new AttendanceEngineError(
          403,
          'INVALID_QR_TOKEN',
          'QR Code presensi tidak dikenali. Pastikan memindai QR terbaru di ruang praktikum.'
        );
      }

      const relevantExpiry = matchesCurrent
        ? Number(challengeData.qrExpiresAtMs || 0)
        : Number(challengeData.previousQrExpiresAtMs || 0);

      if (nowMs > relevantExpiry) {
        throw new AttendanceEngineError(
          410,
          'TOKEN_EXPIRED',
          'QR Code telah kedaluwarsa (melebihi 60 detik). Silakan pindai QR terbaru.'
        );
      }
    } else {
      const codeMatch = timingSafeMatch(challengeData.manualCode, suppliedManualCode);
      if (!codeMatch) {
        const remainingAttempts = recordFailedAttempt();
        throw new AttendanceEngineError(
          403,
          'INVALID_CODE',
          `Kode presensi salah.${
            remainingAttempts <= 2
              ? ` Sisa ${remainingAttempts} percobaan sebelum jeda pengaman.`
              : ''
          }`,
          { remainingAttempts }
        );
      }

      if (nowMs > Number(challengeData.manualExpiresAtMs || 0)) {
        throw new AttendanceEngineError(
          410,
          'CODE_EXPIRED',
          'Kode presensi 6 digit telah kedaluwarsa. Minta Asprak menekan Regenerate Kode.'
        );
      }
    }
  }

  if (rateLimiter) {
    rateLimiter.reset(accountLimitKey);
    rateLimiter.reset(limitKey);
  }

  return {
    sessionId: targetSessionId,
    method: normalizedMethod === 'QR' ? 'QR' : 'MANUAL_CODE',
    challengeData,
  };
};

/**
 * Memeriksa apakah pasangan koordinat latitude dan longitude valid secara geografis.
 * - Tugas: Memastikan kedua nilai bertipe angka finite, berada pada rentang [-90, 90] dan [-180, 180], serta bukan titik (0, 0).
 * - Mengurus: Validasi koordinat GPS perangkat dan laboratorium.
 * - Berkaitan dengan: `evaluateLaboratoryGeofence` di `attendanceEngine.js`.
 */
const hasValidGeoCoordinate = (latitude, longitude) =>
  typeof latitude === 'number' &&
  typeof longitude === 'number' &&
  Number.isFinite(latitude) &&
  Number.isFinite(longitude) &&
  Math.abs(latitude) <= 90 &&
  Math.abs(longitude) <= 180 &&
  !(latitude === 0 && longitude === 0);

/**
 * Menghitung jarak permukaan bumi antara dua titik koordinat menggunakan rumus Haversine.
 * - Tugas: Mengonversi derajat ke radian dan menghitung jarak dalam satuan meter berdasarkan radius bumi.
 * - Mengurus: Perhitungan jarak geofencing antara posisi mahasiswa dan laboratorium.
 * - Berkaitan dengan: `evaluateLaboratoryGeofence` di `attendanceEngine.js`.
 */
const calculateHaversineDistanceMeters = (lat1, lng1, lat2, lng2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return EARTH_RADIUS_METERS * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
};

/**
 * Mengevaluasi apakah lokasi GPS praktikan valid dan berada di dalam radius geofence laboratorium.
 * - Tugas: Memeriksa konfigurasi koordinat lab, menolak mock GPS, memvalidasi kesegaran timestamp & akurasi GPS, lalu mengecek jarak Haversine terhadap `radiusMeters`.
 * - Mengurus: Data lokasi GPS (`location`), metadata geofence laboratorium (`labData`), dan error geofencing.
 * - Berkaitan dengan: `hasValidGeoCoordinate`, `calculateHaversineDistanceMeters`, `verifyAttendanceChallenge`, dan `submitAttendance`.
 */
const evaluateLaboratoryGeofence = ({ labData, sessionData, location, nowMs = Date.now() }) => {
  const laboratoryId = String(labData?.id || sessionData?.laboratoryId || '').trim();
  const laboratoryName = String(
    labData?.name || sessionData?.laboratoryName || sessionData?.room || 'Laboratorium'
  ).trim();

  const labLat = labData ? Number(labData.latitude) : Number.NaN;
  const labLng = labData ? Number(labData.longitude) : Number.NaN;
  const radiusMeters = labData ? Number(labData.radiusMeters) : Number.NaN;

  if (
    !labData ||
    !hasValidGeoCoordinate(labLat, labLng) ||
    !Number.isFinite(radiusMeters) ||
    radiusMeters <= 0
  ) {
    throw new AttendanceEngineError(
      422,
      'LAB_GEOFENCE_NOT_CONFIGURED',
      `Koordinat atau radius geofencing untuk ${laboratoryName} belum dikonfigurasi oleh Aslab. Hubungi asisten praktikum.`
    );
  }

  if (!location || typeof location !== 'object') {
    throw new AttendanceEngineError(
      400,
      'LOCATION_REQUIRED',
      'Lokasi GPS Anda belum tersedia. Aktifkan GPS perangkat untuk memverifikasi presensi di laboratorium.'
    );
  }

  if (location.mocked === true) {
    throw new AttendanceEngineError(
      403,
      'MOCK_LOCATION_DETECTED',
      'Sistem mendeteksi penggunaan lokasi simulasi (Mock GPS). Matikan aplikasi fake GPS dan gunakan lokasi asli perangkat.'
    );
  }

  const studentLat = Number(location.latitude);
  const studentLng = Number(location.longitude);
  if (!hasValidGeoCoordinate(studentLat, studentLng)) {
    throw new AttendanceEngineError(
      400,
      'LOCATION_REQUIRED',
      'Koordinat GPS perangkat tidak valid. Pastikan GPS aktif dan coba ambil lokasi ulang.'
    );
  }

  const rawTs = location.timestamp ?? location.capturedAtMs;
  const capturedMs =
    typeof rawTs === 'number'
      ? rawTs
      : typeof rawTs === 'string' && rawTs.trim()
      ? /^\d+$/.test(rawTs.trim())
        ? Number(rawTs.trim())
        : Date.parse(rawTs.trim())
      : Number.NaN;

  if (
    !Number.isFinite(capturedMs) ||
    nowMs - capturedMs > MAX_LOCATION_AGE_MS ||
    capturedMs - nowMs > MAX_LOCATION_FUTURE_SKEW_MS
  ) {
    throw new AttendanceEngineError(
      400,
      'LOCATION_STALE',
      'Data lokasi GPS sudah kedaluwarsa. Ambil ulang lokasi terbaru dan coba kembali.'
    );
  }

  const rawAccuracy = location.accuracyMeters ?? location.accuracy;
  const accuracyMeters =
    typeof rawAccuracy === 'number'
      ? rawAccuracy
      : typeof rawAccuracy === 'string' && rawAccuracy.trim()
      ? Number(rawAccuracy.trim())
      : Number.NaN;

  if (
    !Number.isFinite(accuracyMeters) ||
    accuracyMeters < 0 ||
    accuracyMeters > MAX_GPS_ACCURACY_METERS
  ) {
    throw new AttendanceEngineError(
      422,
      'LOW_GPS_ACCURACY',
      'Lokasi belum cukup akurat. Pastikan GPS aktif dan coba kembali.',
      {
        accuracyMeters: Number.isFinite(accuracyMeters)
          ? Math.round(accuracyMeters)
          : null,
        maxAccuracyMeters: MAX_GPS_ACCURACY_METERS,
      }
    );
  }

  const distanceMeters = calculateHaversineDistanceMeters(
    studentLat,
    studentLng,
    labLat,
    labLng
  );
  const roundedDistance = Number(distanceMeters.toFixed(1));
  const roundedAccuracy = Math.round(accuracyMeters);
  const validatedAt = new Date(nowMs).toISOString();

  if (distanceMeters > radiusMeters) {
    const geofencePayload = {
      status: 'OUTSIDE_GEOFENCE',
      valid: false,
      laboratoryId,
      laboratoryName,
      distanceMeters: roundedDistance,
      radiusMeters,
      accuracyMeters: roundedAccuracy,
      validatedAt,
    };

    throw new AttendanceEngineError(
      403,
      'OUTSIDE_GEOFENCE',
      `Anda Belum Berada di Area Laboratorium. Jarak Anda saat ini ${Math.round(
        distanceMeters
      )} m dari ${laboratoryName} (maksimal ${Math.round(radiusMeters)} m).`,
      { geofence: geofencePayload }
    );
  }

  return {
    status: 'VALID',
    valid: true,
    laboratoryId,
    laboratoryName,
    distanceMeters: roundedDistance,
    radiusMeters,
    accuracyMeters: roundedAccuracy,
    studentLatitude: studentLat,
    studentLongitude: studentLng,
    capturedAtIso: new Date(capturedMs).toISOString(),
    validatedAt,
  };
};

/**
 * Memverifikasi kredensial presensi (QR/kode manual), kelayakan praktikan, ketepatan waktu, dan geofence sebelum konfirmasi akhir.
 * - Tugas: Memvalidasi challenge & sesi, mengecek apakah sudah pernah presensi, memvalidasi geofence GPS, lalu menyimpan intent `verifiedStudents` berjangka 2 menit.
 * - Mengurus: Pembacaan `users`, `sessions`, `attendance`, `leaveRequests`, `laboratories`, `classes`, serta penulisan `verifiedStudents`.
 * - Berkaitan dengan: Endpoint `POST /api/attendance/verify` di `attendanceServer.js` dan `submitAttendance`.
 */
const verifyAttendanceChallenge = async ({
  db,
  rateLimiter,
  uid,
  clientIp,
  method,
  qrData,
  qrToken,
  manualCode,
  sessionId,
  location = null,
  nowMs = Date.now(),
}) => {
  const userSnap = await db.collection('users').doc(uid).get();
  if (!userSnap.exists) {
    throw new AttendanceEngineError(403, 'FORBIDDEN', 'Profil pengguna tidak ditemukan.');
  }
  const userData = userSnap.data() || {};
  const role = normalizeLower(userData.role);
  if (role === 'assistant' || (role && role !== 'student' && role !== 'praktikan')) {
    throw new AttendanceEngineError(
      403,
      'FORBIDDEN',
      'Hanya akun praktikan yang dapat melakukan presensi.'
    );
  }

  const resolved = await resolveTargetChallengeAndValidate({
    db,
    rateLimiter,
    uid,
    clientIp,
    method,
    qrData,
    qrToken,
    manualCode,
    sessionId,
    nowMs,
    allowVerifiedIntent: false,
  });

  const targetSessionId = resolved.sessionId;
  const attendanceId = `${targetSessionId}_${uid}`;

  const [sessionSnap, existingAttendanceSnap, approvedLeaveSnap] = await Promise.all([
    db.collection('sessions').doc(targetSessionId).get(),
    db.collection('attendance').doc(attendanceId).get(),
    db
      .collection('leaveRequests')
      .where('sessionId', '==', targetSessionId)
      .where('studentId', '==', uid)
      .where('status', '==', 'APPROVED')
      .limit(1)
      .get(),
  ]);

  if (!sessionSnap.exists) {
    throw new AttendanceEngineError(404, 'NOT_FOUND', 'Sesi praktikum tidak ditemukan.');
  }
  const sessionData = sessionSnap.data() || {};
  assertSessionAllowsAttendance(sessionData);

  let labData = null;
  if (sessionData.laboratoryId) {
    const labSnap = await db.collection('laboratories').doc(String(sessionData.laboratoryId)).get();
    if (labSnap.exists) labData = labSnap.data() || null;
  }

  let classData = null;
  if (sessionData.classId) {
    const clsSnap = await db.collection('classes').doc(String(sessionData.classId)).get();
    if (clsSnap.exists) classData = clsSnap.data() || null;
  }

  if (!resolveStudentEligibility(uid, userData, sessionData, labData, classData)) {
    throw new AttendanceEngineError(
      403,
      'FORBIDDEN',
      'Anda tidak terdaftar pada kelas atau laboratorium untuk sesi praktikum ini.'
    );
  }

  const { gracePeriodMinutes, fineAmount } = resolveEffectivePolicy(sessionData, labData);
  const nowIso = new Date(nowMs).toISOString();
  const hasApprovedLeave = !approvedLeaveSnap.empty;
  const punctuality = evaluatePunctuality({
    sessionDate: sessionData.date,
    sessionStartTime: sessionData.startTime,
    gracePeriodMinutes,
    attendanceTimestampIso: nowIso,
    hasApprovedLeave,
  });

  if (existingAttendanceSnap.exists) {
    return {
      verified: true,
      alreadyAttended: true,
      sessionId: targetSessionId,
      method: resolved.method,
      serverNow: nowIso,
      attendedAtWib: formatWibTime(nowMs),
      session: sanitizeSessionSummary(targetSessionId, sessionData, labData),
      student: {
        uid,
        name: String(userData.name || 'Praktikan'),
        nim: String(userData.nim || ''),
        className: String(userData.className || ''),
      },
      punctuality: {
        attendanceStatus: String(
          existingAttendanceSnap.get('attendanceStatus') || punctuality.attendanceStatus
        ),
        lateMinutes: Number(existingAttendanceSnap.get('lateMinutes') || 0),
        potentialFineAmount: fineAmount,
      },
      existingRecord: existingAttendanceSnap.data(),
    };
  }

  const geofence = evaluateLaboratoryGeofence({
    labData,
    sessionData,
    location,
    nowMs,
  });

  // Simpan intent terverifikasi berjangka pendek (2 menit) agar konfirmasi di UI tetap mulus meski QR rotasi otomatis
  await db
    .collection('attendanceChallenges')
    .doc(targetSessionId)
    .collection('verifiedStudents')
    .doc(uid)
    .set({
      uid,
      sessionId: targetSessionId,
      method: resolved.method,
      verifiedAtMs: nowMs,
      expiresAtMs: nowMs + VERIFIED_INTENT_TTL_MS,
    });

  return {
    verified: true,
    alreadyAttended: false,
    sessionId: targetSessionId,
    method: resolved.method,
    serverNow: nowIso,
    attendedAtWib: formatWibTime(nowMs),
    session: sanitizeSessionSummary(targetSessionId, sessionData, labData),
    student: {
      uid,
      name: String(userData.name || 'Praktikan'),
      nim: String(userData.nim || ''),
      className: String(userData.className || ''),
    },
    punctuality: {
      attendanceStatus: punctuality.attendanceStatus,
      lateMinutes: punctuality.lateMinutes,
      potentialFineAmount: punctuality.shouldFine ? fineAmount : 0,
    },
    geofence: {
      status: geofence.status,
      valid: true,
      laboratoryId: geofence.laboratoryId,
      laboratoryName: geofence.laboratoryName,
      distanceMeters: geofence.distanceMeters,
      radiusMeters: geofence.radiusMeters,
      accuracyMeters: geofence.accuracyMeters,
      validatedAt: geofence.validatedAt,
    },
  };
};

/**
 * Mencatat presensi praktikan secara atomik dan menerbitkan tagihan denda otomatis jika terlambat.
 * - Tugas: Memvalidasi kredensial/intent, mengecek duplikasi presensi, memverifikasi ulang geofence di server, mengevaluasi keterlambatan, lalu menulis `attendance` dan (jika terlambat) `fineInvoices` dalam transaksi Firestore.
 * - Mengurus: Transaksi Firestore pada koleksi `attendance`, `fineInvoices`, `sessions`, `attendanceChallenges`, `verifiedStudents`, `leaveRequests`, `laboratories`, dan `classes`.
 * - Berkaitan dengan: Endpoint `POST /api/attendance/submit` di `attendanceServer.js`, `evaluatePunctuality` (`lateDetectionEngine.js`), dan `buildMonitoringSummary`.
 */
const submitAttendance = async ({
  db,
  rateLimiter,
  uid,
  clientIp,
  method,
  qrData,
  qrToken,
  manualCode,
  sessionId,
  notes = '',
  location = null,
  nowMs = Date.now(),
}) => {
  const userPreSnap = await db.collection('users').doc(uid).get();
  if (!userPreSnap.exists) {
    throw new AttendanceEngineError(403, 'FORBIDDEN', 'Profil pengguna tidak ditemukan.');
  }
  const userPreData = userPreSnap.data() || {};
  const preRole = normalizeLower(userPreData.role);
  if (preRole === 'assistant' || (preRole && preRole !== 'student' && preRole !== 'praktikan')) {
    throw new AttendanceEngineError(
      403,
      'FORBIDDEN',
      'Hanya akun praktikan yang dapat mengirim presensi.'
    );
  }

  const resolved = await resolveTargetChallengeAndValidate({
    db,
    rateLimiter,
    uid,
    clientIp,
    method,
    qrData,
    qrToken,
    manualCode,
    sessionId,
    nowMs,
    allowVerifiedIntent: true,
  });

  const targetSessionId = resolved.sessionId;
  const attendanceId = `${targetSessionId}_${uid}`;
  const cleanNotes = String(notes || '').trim();

  const userRef = db.collection('users').doc(uid);
  const sessionRef = db.collection('sessions').doc(targetSessionId);
  const challengeRef = db.collection('attendanceChallenges').doc(targetSessionId);
  const attendanceRef = db.collection('attendance').doc(attendanceId);
  const invoiceRef = db.collection('fineInvoices').doc(attendanceId);
  const verifiedIntentRef = challengeRef.collection('verifiedStudents').doc(uid);

  const txResult = await db.runTransaction(async (tx) => {
    const leaveQuery = db
      .collection('leaveRequests')
      .where('sessionId', '==', targetSessionId)
      .where('studentId', '==', uid)
      .where('status', '==', 'APPROVED')
      .limit(1);

    const [
      userSnap,
      sessionSnap,
      challengeSnap,
      attendanceSnap,
      invoiceSnap,
      leaveSnap,
      intentSnap,
    ] = await Promise.all([
      tx.get(userRef),
      tx.get(sessionRef),
      tx.get(challengeRef),
      tx.get(attendanceRef),
      tx.get(invoiceRef),
      tx.get(leaveQuery),
      tx.get(verifiedIntentRef),
    ]);

    if (!userSnap.exists) {
      throw new AttendanceEngineError(403, 'FORBIDDEN', 'Profil praktikan tidak ditemukan.');
    }
    const userData = userSnap.data() || {};

    if (!sessionSnap.exists) {
      throw new AttendanceEngineError(404, 'NOT_FOUND', 'Sesi praktikum tidak ditemukan.');
    }
    const sessionData = sessionSnap.data() || {};
    assertSessionAllowsAttendance(sessionData);

    if (!challengeSnap.exists || challengeSnap.get('status') !== 'ACTIVE') {
      throw new AttendanceEngineError(
        409,
        'SESSION_CLOSED',
        'Sesi presensi sudah ditutup.'
      );
    }

    let labData = null;
    if (sessionData.laboratoryId) {
      const labSnap = await tx.get(
        db.collection('laboratories').doc(String(sessionData.laboratoryId))
      );
      if (labSnap.exists) labData = labSnap.data() || null;
    }

    let classData = null;
    if (sessionData.classId) {
      const clsSnap = await tx.get(db.collection('classes').doc(String(sessionData.classId)));
      if (clsSnap.exists) classData = clsSnap.data() || null;
    }

    if (!resolveStudentEligibility(uid, userData, sessionData, labData, classData)) {
      throw new AttendanceEngineError(
        403,
        'FORBIDDEN',
        'Anda tidak terdaftar pada kelas atau laboratorium untuk sesi praktikum ini.'
      );
    }

    if (attendanceSnap.exists) {
      return {
        alreadyAttended: true,
        record: attendanceSnap.data(),
        sessionData,
        labData,
        invoiceDoc: invoiceSnap.exists ? invoiceSnap.data() : null,
      };
    }

    // Validasi ulang koordinat GPS & radius laboratorium pada server saat konfirmasi submit presensi
    const geofence = evaluateLaboratoryGeofence({
      labData,
      sessionData,
      location,
      nowMs,
    });

    const nowIso = new Date(nowMs).toISOString();
    const attendedAt = formatWibTime(nowMs);
    const hasApprovedLeave = !leaveSnap.empty;
    const { gracePeriodMinutes, fineAmount } = resolveEffectivePolicy(sessionData, labData);

    const evaluation = evaluatePunctuality({
      sessionDate: sessionData.date,
      sessionStartTime: sessionData.startTime,
      gracePeriodMinutes,
      attendanceTimestampIso: nowIso,
      hasApprovedLeave,
    });

    const record = {
      id: attendanceId,
      sessionId: targetSessionId,
      studentId: uid,
      studentNim: String(userData.nim || ''),
      studentName: String(userData.name || 'Praktikan'),
      className: String(
        userData.className || sessionData.className || sessionData.targetClassCode || ''
      ),
      timestamp: nowIso,
      attendedAt,
      status: hasApprovedLeave ? 'EXCUSED' : 'Hadir',
      attendanceStatus: evaluation.attendanceStatus,
      lateMinutes: evaluation.lateMinutes,
      fineInvoiceId:
        evaluation.attendanceStatus === 'LATE' ? attendanceId : null,
      notes: cleanNotes,
      laboratoryId: geofence.laboratoryId || String(sessionData.laboratoryId || ''),
      distanceMeters: Math.round(geofence.distanceMeters),
      allowedRadiusMeters: Math.round(geofence.radiusMeters),
      geofenceStatus: 'VALID',
      locationAccuracyMeters: geofence.accuracyMeters,
      locationCapturedAt: geofence.capturedAtIso,
      locationValidatedAt: geofence.validatedAt,
      studentLatitude: geofence.studentLatitude,
      studentLongitude: geofence.studentLongitude,
      verificationMethod: resolved.method,
      verifiedByServer: true,
      serverTimestampMs: nowMs,
    };

    tx.set(attendanceRef, record);

    let invoiceDoc = invoiceSnap.exists ? invoiceSnap.data() : null;
    if (evaluation.shouldFine && !invoiceSnap.exists) {
      const sessionTitle =
        [sessionData.courseName, sessionData.moduleCode]
          .filter(Boolean)
          .join(' - ') ||
        String(sessionData.moduleTitle || 'Sesi Praktikum');

      invoiceDoc = {
        id: attendanceId,
        sessionId: targetSessionId,
        sessionTitle,
        courseCode: String(sessionData.courseCode || ''),
        courseName: String(sessionData.courseName || ''),
        laboratoryId: String(sessionData.laboratoryId || ''),
        laboratoryName: String(
          labData?.name || sessionData.laboratoryName || sessionData.room || 'Laboratorium'
        ),
        studentId: uid,
        studentNim: record.studentNim,
        studentName: record.studentName,
        className: record.className,
        attendanceId,
        attendanceTimestamp: nowIso,
        sessionStartAt: evaluation.sessionStartAt || nowIso,
        gracePeriodMinutes,
        lateMinutes: evaluation.lateMinutes,
        amount: fineAmount,
        status: 'UNPAID',
        latestOrderId: null,
        paidAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      tx.set(invoiceRef, invoiceDoc);
    }

    if (intentSnap.exists) {
      tx.delete(verifiedIntentRef);
    }

    return {
      alreadyAttended: false,
      record,
      sessionData,
      labData,
      invoiceDoc,
      geofence: {
        status: geofence.status,
        valid: true,
        laboratoryId: geofence.laboratoryId,
        laboratoryName: geofence.laboratoryName,
        distanceMeters: geofence.distanceMeters,
        radiusMeters: geofence.radiusMeters,
        accuracyMeters: geofence.accuracyMeters,
        validatedAt: geofence.validatedAt,
      },
    };
  });

  if (txResult.alreadyAttended) {
    throw new AttendanceEngineError(
      409,
      'ALREADY_ATTENDED',
      'Presensi Anda pada sesi ini sudah tercatat sebelumnya.',
      {
        existingRecord: txResult.record,
        session: sanitizeSessionSummary(targetSessionId, txResult.sessionData, txResult.labData),
      }
    );
  }

  const monitoring = await buildMonitoringSummary({
    db,
    sessionId: targetSessionId,
    sessionData: txResult.sessionData,
  });

  return {
    ok: true,
    record: txResult.record,
    fineInvoice: txResult.invoiceDoc,
    geofence: txResult.geofence,
    session: sanitizeSessionSummary(targetSessionId, txResult.sessionData, txResult.labData),
    monitoring,
    serverNow: new Date(nowMs).toISOString(),
  };
};

module.exports = {
  QR_TTL_MS,
  QR_GRACE_OVERLAP_MS,
  MANUAL_CODE_TTL_MS,
  VERIFIED_INTENT_TTL_MS,
  MAX_INVALID_ATTEMPTS,
  ATTEMPT_WINDOW_MS,
  MAX_GPS_ACCURACY_METERS,
  MAX_LOCATION_AGE_MS,
  AttendanceEngineError,
  hasValidGeoCoordinate,
  calculateHaversineDistanceMeters,
  evaluateLaboratoryGeofence,
  normalizeClassCode,
  isClassMatching,
  formatWibTime,
  timingSafeMatch,
  generateQrToken,
  generateManualCode,
  buildQrPayload,
  parseQrPayload,
  normalizeManualCode,
  createRateLimiter,
  resolveAssistantAuthorization,
  resolveStudentEligibility,
  sanitizeSessionSummary,
  buildMonitoringSummary,
  getChallengeStatus,
  createOrRefreshChallenge,
  closeAttendanceWindow,
  closeSessionWithChallenge,
  verifyAttendanceChallenge,
  submitAttendance,
};
