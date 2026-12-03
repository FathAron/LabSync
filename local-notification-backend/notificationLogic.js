const SCHEDULE_FIELDS = [
  'courseName',
  'courseCode',
  'moduleCode',
  'moduleTitle',
  'targetClassCode',
  'targetClassName',
  'mainClass',
  'groupCode',
  'className',
  'class',
  'day',
  'date',
  'startTime',
  'endTime',
  'time',
  'room',
  'laboratoryId',
  'laboratoryName',
];

/**
 * Menormalkan nilai teks menjadi string huruf kapital tanpa spasi berlebih.
 * - Tugas: Mengubah nilai input menjadi string trim uppercase untuk perbandingan yang konsisten.
 * - Mengurus: Data string status atau nama kelas.
 * - Berkaitan dengan: `shouldNotifySessionOpened`, `shouldNotifyLeaveReviewed`, dan `local-notification-backend/index.js`.
 */
const normalize = (value) => String(value ?? '').trim().toUpperCase();

/**
 * Menormalkan kode kelas utama praktikan atau sesi praktikum.
 * - Tugas: Menghapus awalan "KELAS " dan menyeragamkan format huruf tunggal (A-F), `IF-xx-x`, atau `LAB.`.
 * - Mengurus: String kode/nama kelas.
 * - Berkaitan dengan: `isClassMatching` di `notificationLogic.js`.
 */
const normalizeMainClass = (input) => {
  if (typeof input !== 'string') return '';
  let trimmed = input.trim().toUpperCase();
  if (!trimmed) return '';

  trimmed = trimmed.replace(/^(KELAS\s+)+/i, '').trim();

  // 1. Jika single letter A-F (kelas akademik utama baru)
  if (/^[A-F]$/.test(trimmed)) {
    return trimmed;
  }

  // 2. Format lama IF-xx-x (contoh: IF-26-C, IF-26-A)
  // JANGAN diekstrak huruf terakhirnya! Pertahankan sebagai identitas kelas testing lama.
  if (/^IF-\d{2}-[A-Z0-9]+$/i.test(trimmed)) {
    return trimmed;
  }

  if (/^LAB\.?\s+/i.test(trimmed)) {
    return trimmed;
  }

  return trimmed;
};

/**
 * Memeriksa kecocokan antara kelas praktikan dan kelas target sesi praktikum.
 * - Tugas: Menormalkan kedua nama kelas menggunakan `normalizeMainClass` lalu membandingkannya.
 * - Mengurus: Data kelas mahasiswa dan kelas sesi.
 * - Berkaitan dengan: `normalizeMainClass` dan `getTokensForClassNames` di `local-notification-backend/index.js`.
 */
const isClassMatching = (studentClass, sessionClass) => {
  const normStudent = normalizeMainClass(studentClass);
  const normSession = normalizeMainClass(sessionClass);
  if (!normStudent || !normSession) {
    return false;
  }
  return normStudent === normSession;
};

/**
 * Menormalkan nilai field jadwal menjadi string yang aman dibandingkan.
 * - Tugas: Mengembalikan string kosong untuk `null`/`undefined` atau hasil `String(value).trim()`.
 * - Mengurus: Nilai properti jadwal sesi.
 * - Berkaitan dengan: `hasScheduleDetails` dan `hasScheduleChanged`.
 */
const normalizeField = (value) => {
  if (value === null || value === undefined) return '';
  return String(value).trim();
};

/**
 * Mengecek apakah dokumen sesi memiliki minimal satu detail jadwal yang terisi.
 * - Tugas: Menguji apakah ada field dalam `SCHEDULE_FIELDS` yang tidak kosong.
 * - Mengurus: Objek data sesi praktikum.
 * - Berkaitan dengan: `SCHEDULE_FIELDS` dan `hasScheduleChanged`.
 */
const hasScheduleDetails = (session) =>
  SCHEDULE_FIELDS.some((field) => normalizeField(session?.[field]) !== '');

/**
 * Mendeteksi apakah terdapat perubahan jadwal antara snapshot sesi sebelumnya dan saat ini.
 * - Tugas: Membandingkan setiap field pada `SCHEDULE_FIELDS` antara `previousSession` dan `currentSession`.
 * - Mengurus: Data sesi sebelum dan sesudah pembaruan Firestore.
 * - Berkaitan dengan: `hasScheduleDetails`, `watchSessions`, dan `handleSessionScheduleChanged` di `index.js`.
 */
const hasScheduleChanged = (previousSession, currentSession) => {
  if (!currentSession) return false;
  if (!previousSession) return hasScheduleDetails(currentSession);

  return SCHEDULE_FIELDS.some(
    (field) =>
      normalizeField(previousSession[field]) !==
      normalizeField(currentSession[field])
  );
};

/**
 * Menentukan apakah notifikasi pembukaan sesi perlu dikirim.
 * - Tugas: Mengecek transisi status sesi menjadi `ACTIVE` dari status selain `ACTIVE`.
 * - Mengurus: Status sesi `previousSession` dan `currentSession`.
 * - Berkaitan dengan: `watchSessions` dan `handleSessionOpened` di `local-notification-backend/index.js`.
 */
const shouldNotifySessionOpened = (previousSession, currentSession) =>
  normalize(currentSession?.status) === 'ACTIVE' &&
  normalize(previousSession?.status) !== 'ACTIVE';

/**
 * Menentukan apakah notifikasi peninjauan pengajuan izin perlu dikirim.
 * - Tugas: Mengecek transisi status izin dari `PENDING` menjadi `APPROVED` atau `REJECTED`.
 * - Mengurus: Status pengajuan izin `previousLeave` dan `currentLeave`.
 * - Berkaitan dengan: `watchLeaveRequests` dan `handleLeaveReviewed` di `local-notification-backend/index.js`.
 */
const shouldNotifyLeaveReviewed = (previousLeave, currentLeave) =>
  normalize(previousLeave?.status) === 'PENDING' &&
  ['APPROVED', 'REJECTED'].includes(normalize(currentLeave?.status));

/**
 * Mengumpulkan daftar nama/kode kelas unik yang terdampak oleh perubahan sesi.
 * - Tugas: Mengambil semua kandidat field kelas dari sesi lama dan baru lalu menghapus duplikat berdasarkan versi uppercase.
 * - Mengurus: Array nama kelas target untuk pengiriman notifikasi.
 * - Berkaitan dengan: `handleSessionScheduleChanged` dan `getTokensForClassNames` di `index.js`.
 */
const getAffectedClassNames = (previousSession, currentSession) => {
  const values = [
    previousSession?.targetClassCode,
    previousSession?.targetClassName,
    previousSession?.mainClass,
    previousSession?.groupCode,
    previousSession?.className || previousSession?.class,
    currentSession?.targetClassCode,
    currentSession?.targetClassName,
    currentSession?.mainClass,
    currentSession?.groupCode,
    currentSession?.className || currentSession?.class,
  ]
    .map((value) => String(value ?? '').trim())
    .filter(Boolean);

  const unique = new Map();
  for (const value of values) unique.set(normalize(value), value);
  return [...unique.values()];
};

/**
 * Membuat ID event idempoten untuk notifikasi perubahan jadwal sesi.
 * - Tugas: Menggabungkan `sessionId` dan `updateTimeMillis` menjadi key dokumen dispatch.
 * - Mengurus: Identitas event notifikasi `SCHEDULE_CHANGED`.
 * - Berkaitan dengan: `dispatchNotification` dan `handleSessionScheduleChanged` di `index.js`.
 */
const makeScheduleEventId = (sessionId, updateTimeMillis) =>
  `session-${sessionId}-schedule-${updateTimeMillis}`;

/**
 * Membuat ID event idempoten untuk notifikasi sesi praktikum dibuka.
 * - Tugas: Membentuk ID unik berdasarkan `sessionId` dan opsional `updateTimeMillis`.
 * - Mengurus: Identitas event notifikasi `SESSION_OPENED`.
 * - Berkaitan dengan: `dispatchNotification` dan `handleSessionOpened` di `index.js`.
 */
const makeSessionOpenedEventId = (sessionId, updateTimeMillis) =>
  updateTimeMillis
    ? `session-${sessionId}-opened-${updateTimeMillis}`
    : `session-${sessionId}-opened`;

/**
 * Menyusun payload judul, isi, dan metadata notifikasi perubahan/pembuatan jadwal praktikum.
 * - Tugas: Memformat detail mata kuliah, modul, tanggal, waktu, dan lokasi laboratorium menjadi pesan notifikasi Expo.
 * - Mengurus: Objek payload notifikasi (`title`, `body`, `data`).
 * - Berkaitan dengan: `handleSessionScheduleChanged` dan `sendExpoPush` di `index.js`.
 */
const buildScheduleNotification = ({
  sessionId,
  session,
  previousSession,
}) => {
  const className = String(
    session?.className || session?.class || 'kelas terkait'
  ).trim();
  const courseName = String(session?.courseName || 'Praktikum').trim();
  const moduleCode = String(session?.moduleCode || '').trim();
  const date = [session?.day, session?.date]
    .map((value) => String(value ?? '').trim())
    .filter(Boolean)
    .join(', ');
  const time = session?.startTime && session?.endTime
    ? `${session.startTime}–${session.endTime}`
    : String(session?.time || '').trim();
  const location = String(
    session?.laboratoryName || session?.room || 'lokasi belum ditentukan'
  ).trim();
  const sessionName = [courseName, moduleCode]
    .filter(Boolean)
    .join(' - ');
  const details = [date, time, location]
    .filter(Boolean)
    .join(' • ');
  const isNewSchedule = !previousSession;

  return {
    title: isNewSchedule
      ? 'Jadwal Praktikum Baru'
      : 'Jadwal Praktikum Diperbarui',
    body: isNewSchedule
      ? `${sessionName} untuk kelas ${className} tersedia${details ? `: ${details}` : '.'}`
      : `${sessionName} untuk kelas ${className} diperbarui${details ? `: ${details}` : '.'}`,
    data: {
      type: 'SCHEDULE_CHANGED',
      sessionId,
      className,
      url: '/student',
    },
  };
};

module.exports = {
  SCHEDULE_FIELDS,
  normalize,
  hasScheduleDetails,
  hasScheduleChanged,
  shouldNotifySessionOpened,
  shouldNotifyLeaveReviewed,
  getAffectedClassNames,
  makeScheduleEventId,
  makeSessionOpenedEventId,
  buildScheduleNotification,
  normalizeMainClass,
  isClassMatching,
};
