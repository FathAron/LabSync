// TASK-04 - Helper modul praktikan.

import { isClassMatching } from '../../utils/classUtils';
import { colors } from './studentTokens';
import type {
  AttendanceInfo,
  CentralState,
  Id,
  SessionInfo,
  SessionStatus,
  StudentInfo,
} from './types';

export const SESSION_STATUS = {
  PENDING: 'PENDING',
  ACTIVE: 'ACTIVE',
  CLOSED: 'CLOSED',
} as const;

export const MESSAGES = {
  alreadyAttended: 'Anda sudah melakukan presensi pada sesi ini.',
  sessionNotActive: 'Presensi hanya dapat dilakukan saat sesi dibuka.',
  missingStudent: 'Identitas praktikan belum tersedia. Pilih identitas terlebih dahulu.',
  missingSession: 'Data sesi tidak ditemukan.',
  wrongClass: 'Sesi ini bukan untuk kelasmu.',
  recordUnavailable: 'Fitur pencatatan presensi belum terhubung.',
  genericError: 'Presensi gagal dicatat. Silakan coba lagi.',
  success: 'Presensi berhasil dicatat.',
} as const;

interface StatusMeta {
  label: string;
  description: string;
  buttonLabel: string;
  fg: string;
  bg: string;
  dot: string;
}

export const STATUS_META: Record<SessionStatus, StatusMeta> = {
  PENDING: {
    label: 'Belum Dibuka',
    description: 'Menunggu asisten membuka sesi praktikum.',
    buttonLabel: 'Presensi Belum Dibuka',
    fg: colors.warningDark,
    bg: colors.warningSoft,
    dot: colors.warning,
  },
  ACTIVE: {
    label: 'Sesi Aktif',
    description: 'Sesi praktikum sedang berlangsung. Presensi dapat dilakukan.',
    buttonLabel: 'Catat Presensi Sekarang',
    fg: colors.successDark,
    bg: colors.successSoft,
    dot: colors.success,
  },
  CLOSED: {
    label: 'Sesi Selesai',
    description: 'Sesi praktikum telah selesai dan ditutup oleh asisten.',
    buttonLabel: 'Sesi Telah Selesai',
    fg: colors.textMuted,
    bg: colors.neutralSoft,
    dot: colors.neutral,
  },
};

/**
 * Memeriksa apakah suatu nilai terisi (bukan `undefined`, `null`, atau string kosong).
 * - **Mengurus**: Validasi keberadaan nilai primitif/objek sebelum diproses lebih lanjut.
 * - **Berkaitan dengan**: `pickFirst`, `getJakartaParts`, `formatClock`, dan `interpretRecordResult`.
 */
const isPresent = (value: unknown): boolean =>
  value !== undefined && value !== null && value !== '';

/**
 * Mengonversi nilai tak bertipe (`unknown`) menjadi objek record jika berupa objek non-null.
 * - **Mengurus**: Penyaringan aman tipe objek untuk pembacaan properti dinamis.
 * - **Berkaitan dengan**: `pickFirst`, `readStudent`, `readSession`, `readRecord`, dan `interpretRecordResult`.
 */
const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;

/**
 * Mengonversi nilai tak bertipe menjadi string dengan fallback default jika bukan string atau angka.
 * - **Mengurus**: Normalisasi nilai teks dari data mentah API/Firestore.
 * - **Berkaitan dengan**: `sameText`, `readStudent`, `readSession`, dan `readRecord`.
 */
const asText = (value: unknown, fallback = ''): string => {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return fallback;
};

/**
 * Mengekstrak nilai ID yang valid (`string` atau `number`) dari data tak bertipe.
 * - **Mengurus**: Validasi tipe ID sebelum dipakai untuk pencocokan entitas.
 * - **Berkaitan dengan**: `sameId`, `readStudent`, `readSession`, dan `readRecord`.
 */
const asId = (value: unknown): Id | undefined =>
  typeof value === 'string' || typeof value === 'number' ? value : undefined;

// Ambil nilai pertama yang ada dari daftar kemungkinan nama field.
/**
 * Mengambil nilai pertama yang terisi dari daftar kemungkinan nama field pada suatu objek.
 * - **Mengurus**: Normalisasi field objek yang memiliki variasi penamaan properti.
 * - **Berkaitan dengan**: `asRecord`, `isPresent`, `readStudent`, `readSession`, dan `readRecord`.
 */
export const pickFirst = (obj: unknown, keys: string[]): unknown => {
  const record = asRecord(obj);
  if (!record) return undefined;
  for (const key of keys) {
    const value = record[key];
    if (isPresent(value)) return value;
  }
  return undefined;
};

// Bandingkan ID tanpa peduli tipe (angka 1 vs string "1").
/**
 * Membandingkan dua nilai ID secara setara tanpa membedakan tipe string maupun angka.
 * - **Mengurus**: Perbandingan aman antara ID bertipe `string` dan `number`.
 * - **Berkaitan dengan**: `asId`, `findStudentRecord`, dan `useStudentModule`.
 */
export const sameId = (a: unknown, b: unknown): boolean => {
  const x = asId(a);
  const y = asId(b);
  if (x === undefined || y === undefined) return false;
  return String(x) === String(y);
};

/**
 * Menentukan apakah praktikan diizinkan melakukan presensi pada suatu sesi praktikum.
 * Syarat: sesi berstatus `ACTIVE`, gerbang presensi terbuka (`attendanceOpen === true`), dan belum presensi.
 * - **Mengurus**: Validasi status sesi dan status kehadiran praktikan untuk kontrol UI/aksi presensi.
 * - **Berkaitan dengan**: `SESSION_STATUS` serta komponen/screen presensi praktikan.
 */
export const canStudentAttendSession = (
  session: { status?: string; attendanceOpen?: boolean } | null | undefined,
  attended = false
): boolean =>
  Boolean(
    session &&
      session.status === SESSION_STATUS.ACTIVE &&
      session.attendanceOpen === true &&
      !attended
  );

/**
 * Membandingkan dua nilai teks secara case-insensitive setelah menghapus spasi di tepi.
 * - **Mengurus**: Normalisasi dan perbandingan dua string/nilai teks.
 * - **Berkaitan dengan**: `asText` dan utilitas pencocokan teks modul praktikan.
 */
export const sameText = (a: unknown, b: unknown): boolean =>
  asText(a).trim().toLowerCase() === asText(b).trim().toLowerCase();

/**
 * Menormalkan objek data mentah mahasiswa menjadi struktur `StudentInfo` yang terstandar.
 * - **Mengurus**: Ekstraksi `id`, `name`, `nim`, `classCode`, dan `className` dari berbagai variasi nama field.
 * - **Berkaitan dengan**: `pickFirst`, `useStudentModule`, dan state `currentStudent` di `AppContext`.
 */
export const readStudent = (student: unknown): StudentInfo | null => {
  if (!asRecord(student)) return null;
  const id = asId(pickFirst(student, ['id', 'studentId', 'nim']));
  if (id === undefined) return null; // tanpa ID, identitas dianggap belum tersedia

  const className = asText(pickFirst(student, ['className', 'class', 'kelas']));
  const classCode = asText(pickFirst(student, ['classCode'])) || className;

  return {
    id,
    name: asText(pickFirst(student, ['name', 'fullName', 'nama']), 'Tanpa nama'),
    nim: asText(pickFirst(student, ['nim', 'studentNumber']), '-'),
    classCode,
    className,
    raw: student,
  };
};

/**
 * Type guard untuk memastikan string status sesi bernilai `PENDING`, `ACTIVE`, atau `CLOSED`.
 * - **Mengurus**: Validasi nilai `SessionStatus` sebelum membentuk `SessionInfo`.
 * - **Berkaitan dengan**: `readSession` dan konstanta `SESSION_STATUS`.
 */
const isSessionStatus = (value: string): value is SessionStatus =>
  value === 'PENDING' || value === 'ACTIVE' || value === 'CLOSED';

/**
 * Menormalkan objek data mentah sesi praktikum menjadi struktur `SessionInfo` yang konsisten.
 * - **Mengurus**: Pemetaan status sesi, kelas target, jadwal, ruang, dan nama asisten dari data mentah.
 * - **Berkaitan dengan**: `toSessions`, `isSessionStatus`, `pickFirst`, dan `useStudentModule`.
 */
export const readSession = (session: unknown): SessionInfo | null => {
  if (!asRecord(session)) return null;
  const id = asId(pickFirst(session, ['id', 'sessionId']));
  if (id === undefined) return null;

  const rawStatus = asText(pickFirst(session, ['status']), 'PENDING').trim().toUpperCase();
  // Status tidak dikenal diperlakukan PENDING => presensi tidak bisa dilakukan.
  const status: SessionStatus = isSessionStatus(rawStatus) ? rawStatus : 'PENDING';

  const assistant = pickFirst(session, ['assistantName', 'assistant', 'asistenName', 'asisten']);
  const assistantName = asRecord(assistant)
    ? asText(pickFirst(assistant, ['name', 'fullName']))
    : asText(assistant);

  const mainClassVal = asText(pickFirst(session, ['mainClass']));
  const groupCodeVal = asText(pickFirst(session, ['groupCode']));
  const targetClassCodeVal = asText(pickFirst(session, ['targetClassCode']));
  const targetClassNameVal = asText(pickFirst(session, ['targetClassName']));

  return {
    id,
    status,
    attendanceOpen: pickFirst(session, ['attendanceOpen']) === true,
    courseName: asText(
      pickFirst(session, ['courseName', 'practicumName', 'practicum', 'subject', 'title', 'name']),
      'Praktikum'
    ),
    moduleCode: asText(pickFirst(session, ['moduleCode', 'sessionCode', 'code', 'module'])),
    moduleTitle: asText(pickFirst(session, ['moduleTitle', 'moduleName', 'topic'])),
    className: asText(pickFirst(session, ['mainClass', 'className', 'class', 'kelas'])),
    ...(targetClassCodeVal ? { targetClassCode: targetClassCodeVal } : {}),
    ...(targetClassNameVal ? { targetClassName: targetClassNameVal } : {}),
    ...(mainClassVal ? { mainClass: mainClassVal } : {}),
    ...(groupCodeVal ? { groupCode: groupCodeVal } : {}),
    date: pickFirst(session, ['date', 'sessionDate']),
    startTime: pickFirst(session, ['startTime', 'start', 'timeStart']),
    endTime: pickFirst(session, ['endTime', 'end', 'timeEnd']),
    room: asText(pickFirst(session, ['room', 'lab', 'location'])),
    assistantName,
    raw: session,
  };
};

/**
 * Menormalkan objek data mentah catatan presensi menjadi struktur `AttendanceInfo`.
 * - **Mengurus**: Ekstraksi ID sesi, ID mahasiswa, timestamp, status kehadiran, keterlambatan, dan catatan meja.
 * - **Berkaitan dengan**: `toRecords`, `pickFirst`, dan `useStudentModule`.
 */
export const readRecord = (record: unknown): AttendanceInfo | null => {
  if (!asRecord(record)) return null;
  const studentField = pickFirst(record, ['student']);
  const rawAttendanceStatus = asText(pickFirst(record, ['attendanceStatus'])).toUpperCase();
  const attendanceStatus =
    rawAttendanceStatus === 'ON_TIME' ||
    rawAttendanceStatus === 'LATE' ||
    rawAttendanceStatus === 'EXCUSED'
      ? rawAttendanceStatus
      : undefined;
  const rawLateMinutes = pickFirst(record, ['lateMinutes']);

  return {
    id: asId(pickFirst(record, ['id', 'attendanceId'])),
    sessionId: asId(pickFirst(record, ['sessionId'])),
    studentId:
      asId(pickFirst(record, ['studentId'])) ??
      asId(pickFirst(studentField, ['id', 'studentId', 'nim'])),
    timestamp: pickFirst(record, ['timestamp', 'attendedAt', 'createdAt', 'checkInTime', 'time']),
    status: asText(pickFirst(record, ['status'])) || undefined,
    attendanceStatus,
    lateMinutes: typeof rawLateMinutes === 'number' ? rawLateMinutes : undefined,
    notes: asText(
      pickFirst(record, ['notes', 'note', 'tableNumber', 'deskNumber', 'seat', 'position'])
    ),
    raw: record,
  };
};

/**
 * Mengonversi array data mentah sesi menjadi daftar `SessionInfo[]` yang valid.
 * - **Mengurus**: Pemetaan massal elemen menggunakan `readSession` dan penyaringan nilai `null`.
 * - **Berkaitan dengan**: `readSession` dan `useStudentModule`.
 */
export const toSessions = (sessions: unknown): SessionInfo[] =>
  Array.isArray(sessions)
    ? sessions.map(readSession).filter((s): s is SessionInfo => s !== null)
    : [];

/**
 * Mengonversi array data mentah presensi menjadi daftar `AttendanceInfo[]` yang valid.
 * - **Mengurus**: Pemetaan massal elemen menggunakan `readRecord` dan penyaringan nilai `null`.
 * - **Berkaitan dengan**: `readRecord`, `checkAttended`, dan `useStudentModule`.
 */
export const toRecords = (attendanceList: unknown): AttendanceInfo[] =>
  Array.isArray(attendanceList)
    ? attendanceList.map(readRecord).filter((r): r is AttendanceInfo => r !== null)
    : [];

/**
 * Mencari catatan presensi milik mahasiswa tertentu pada sesi tertentu dari daftar `AttendanceInfo[]`.
 * - **Mengurus**: Pencarian kecocokan `studentId` dan `sessionId` dalam array riwayat presensi.
 * - **Berkaitan dengan**: `sameId`, `checkAttended`, dan `useStudentModule`.
 */
export const findStudentRecord = (
  records: AttendanceInfo[],
  studentId: Id,
  sessionId: Id
): AttendanceInfo | null =>
  records.find((r) => sameId(r.studentId, studentId) && sameId(r.sessionId, sessionId)) ?? null;

/**
 * Memeriksa apakah mahasiswa sudah tercatat hadir pada sesi tertentu melalui daftar lokal maupun callback state pusat.
 * - **Mengurus**: Pengecekan kehadiran pada `central.attendanceList` dan `central.hasStudentAttended`.
 * - **Berkaitan dengan**: `CentralState`, `findStudentRecord`, dan `toRecords`.
 */
export const checkAttended = (central: CentralState, studentId: Id, sessionId: Id): boolean => {
  if (findStudentRecord(toRecords(central.attendanceList), studentId, sessionId)) return true;
  if (typeof central.hasStudentAttended === 'function') {
    try {
      return Boolean(central.hasStudentAttended(sessionId, studentId));
    } catch {
      return false;
    }
  }
  return false;
};

const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Menambahkan nol di depan angka satu digit agar selalu berformat dua digit (misalnya `07`).
 * - **Mengurus**: Pemformatan komponen jam dan menit waktu.
 * - **Berkaitan dengan**: `formatTimeWIB` dan `formatClock`.
 */
const pad = (n: number): string => String(n).padStart(2, '0');

interface JakartaParts {
  year: number;
  monthIndex: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
}

/**
 * Memecah input tanggal/waktu menjadi komponen kalender dan jam dalam zona waktu Jakarta (WIB / UTC+7).
 * - **Mengurus**: Parsing string `YYYY-MM-DD`, ISO timestamp, `Date`, atau angka milidetik ke `JakartaParts`.
 * - **Berkaitan dengan**: `formatDateID`, `formatTimeWIB`, `formatClock`, dan `parseSessionTimeMs` di `labActivityUtils`.
 */
export const getJakartaParts = (input: unknown): JakartaParts | null => {
  if (!isPresent(input)) return null;

  if (typeof input === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
    if (m) {
      const year = Number(m[1]);
      const monthIndex = Number(m[2]) - 1;
      const day = Number(m[3]);
      const check = new Date(Date.UTC(year, monthIndex, day));
      if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() !== monthIndex ||
        check.getUTCDate() !== day
      ) {
        return null;
      }
      return { year, monthIndex, day, hour: 0, minute: 0, weekday: check.getUTCDay() };
    }
  }

  let ms: number;
  if (input instanceof Date) ms = input.getTime();
  else if (typeof input === 'string' || typeof input === 'number') ms = new Date(input).getTime();
  else return null;
  if (Number.isNaN(ms)) return null;

  const shifted = new Date(ms + JAKARTA_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    monthIndex: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
  };
};

// "Rabu, 21 Oktober 2026"
/**
 * Memformat tanggal menjadi teks bahasa Indonesia lengkap (contoh: `"Rabu, 21 Oktober 2026"`).
 * - **Mengurus**: Konversi input tanggal menjadi label hari, tanggal, bulan, dan tahun berbahasa Indonesia.
 * - **Berkaitan dengan**: `getJakartaParts` dan komponen tampilan jadwal seperti `LaboratoryMapsView`.
 */
export const formatDateID = (input: unknown): string | null => {
  const p = getJakartaParts(input);
  if (!p) return null;
  return `${DAYS[p.weekday]}, ${p.day} ${MONTHS[p.monthIndex]} ${p.year}`;
};

// "14:05 WIB"
/**
 * Memformat waktu dari input tanggal/timestamp menjadi string jam WIB (contoh: `"14:05 WIB"`).
 * - **Mengurus**: Konversi timestamp zona waktu Jakarta menjadi label `HH:mm WIB`.
 * - **Berkaitan dengan**: `getJakartaParts` dan tampilan riwayat waktu presensi praktikan.
 */
export const formatTimeWIB = (input: unknown): string | null => {
  const p = getJakartaParts(input);
  if (!p) return null;
  return `${pad(p.hour)}:${pad(p.minute)} WIB`;
};

// '13:30' / '13.30' / ISO -> '13:30'
/**
 * Menormalkan format jam (seperti `'13.30'`, `'13:30'`, atau ISO string) menjadi string `'HH:mm'`.
 * - **Mengurus**: Parsing string jam atau timestamp menjadi format jam 24-jam standar.
 * - **Berkaitan dengan**: `getJakartaParts`, `formatTimeRange`, dan `parseSessionTimeMs` di `labActivityUtils`.
 */
export const formatClock = (value: unknown): string | null => {
  if (!isPresent(value)) return null;
  if (typeof value === 'string') {
    const m = /^(\d{1,2})[:.](\d{2})$/.exec(value.trim());
    if (m) return `${pad(Number(m[1]))}:${m[2]}`;
  }
  const p = getJakartaParts(value);
  if (!p) return null;
  return `${pad(p.hour)}:${pad(p.minute)}`;
};

// "13:30 - 16:30 WIB"
/**
 * Memformat waktu mulai dan selesai menjadi rentang waktu WIB (contoh: `"13:30 - 16:30 WIB"`).
 * - **Mengurus**: Penggabungan hasil `formatClock` untuk waktu mulai dan waktu selesai sesi.
 * - **Berkaitan dengan**: `formatClock` dan tampilan jadwal sesi pada `LaboratoryMapsView`.
 */
export const formatTimeRange = (start: unknown, end: unknown): string | null => {
  const s = formatClock(start);
  const e = formatClock(end);
  if (s && e) return `${s} - ${e} WIB`;
  if (s) return `${s} WIB`;
  return null;
};

// Milidetik dari timestamp, NaN jika tidak valid (dipakai untuk mengurutkan riwayat).
/**
 * Mengonversi nilai timestamp (`Date`, `string`, atau `number`) menjadi angka milidetik, atau `NaN` jika tidak valid.
 * - **Mengurus**: Konversi waktu untuk kebutuhan pengurutan riwayat presensi secara kronologis.
 * - **Berkaitan dengan**: `useStudentModule` saat mengurutkan `historyItems`.
 */
export const timestampToMs = (value: unknown): number => {
  if (!isPresent(value)) return Number.NaN;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string' || typeof value === 'number') return new Date(value).getTime();
  return Number.NaN;
};

/**
 * Menghitung nilai numerik UTC untuk mengurutkan sesi berdasarkan tanggal dan jam mulainya.
 * - **Mengurus**: Kombinasi `date` dan `startTime` dari `SessionInfo` menjadi kunci pengurutan numerik.
 * - **Berkaitan dengan**: `getJakartaParts`, `formatClock`, dan `sortSessions`.
 */
const sessionSortValue = (session: SessionInfo): number => {
  const p = getJakartaParts(session.date ?? session.startTime);
  if (!p) return Number.MAX_SAFE_INTEGER;
  let hour = p.hour;
  let minute = p.minute;
  const clock = formatClock(session.startTime);
  if (clock) {
    const [h, m] = clock.split(':').map(Number);
    hour = h;
    minute = m;
  }
  return Date.UTC(p.year, p.monthIndex, p.day, hour, minute);
};

const STATUS_RANK: Record<SessionStatus, number> = { ACTIVE: 0, PENDING: 1, CLOSED: 2 };

// Sesi aktif paling atas, lalu yang akan datang, lalu yang sudah ditutup.
/**
 * Mengurutkan daftar sesi praktikum dengan prioritas status (`ACTIVE`, `PENDING`, `CLOSED`) lalu waktu mulai.
 * - **Mengurus**: Pengurutan salinan array `SessionInfo[]` menggunakan `STATUS_RANK` dan `sessionSortValue`.
 * - **Berkaitan dengan**: `filterSessionsForStudent` dan `sessionSortValue`.
 */
export const sortSessions = (list: SessionInfo[]): SessionInfo[] =>
  [...list].sort((a, b) => {
    const rank = STATUS_RANK[a.status] - STATUS_RANK[b.status];
    if (rank !== 0) return rank;
    return sessionSortValue(a) - sessionSortValue(b);
  });

// Isolasi jadwal praktikan berdasarkan kelas terstandar (tanpa fallback membocorkan semua kelas).
/**
 * Menyaring dan mengurutkan daftar sesi praktikum agar hanya menampilkan sesi yang sesuai dengan kelas mahasiswa.
 * - **Mengurus**: Isolasi jadwal berdasarkan `classCode`/`className` mahasiswa terhadap kelas target sesi.
 * - **Berkaitan dengan**: `isClassMatching` (`classUtils`), `sortSessions`, dan `useStudentModule`.
 */
export const filterSessionsForStudent = (
  sessions: SessionInfo[],
  student: Pick<StudentInfo, 'className' | 'classCode'> | null
): SessionInfo[] => {
  if (!student) return [];
  const studentIdentity = student.classCode || student.className;
  if (!String(studentIdentity || '').trim()) return [];

  const filtered = sessions.filter((session) => {
    const targetClass =
      session.targetClassCode || session.mainClass || session.className;
    return isClassMatching(studentIdentity, targetClass);
  });

  return sortSessions(filtered);
};

/**
 * Menerjemahkan berbagai bentuk hasil return dari fungsi pencatatan presensi menjadi `{ ok, message }`.
 * - **Mengurus**: Normalisasi respons boolean, `null`, atau objek `{ success, ok, error, message }`.
 * - **Berkaitan dengan**: `MESSAGES` dan fungsi pencatatan presensi pada modul praktikan.
 */
export const interpretRecordResult = (result: unknown): { ok: boolean; message: string } => {
  if (result === false || result === null) {
    return { ok: false, message: MESSAGES.genericError };
  }
  const record = asRecord(result);
  if (record) {
    const failed =
      record.success === false || record.ok === false || isPresent(record.error);
    if (failed) {
      const message =
        (typeof record.message === 'string' && record.message) ||
        (typeof record.error === 'string' && record.error) ||
        MESSAGES.genericError;
      return { ok: false, message };
    }
  }
  return { ok: true, message: '' };
};
