import type {
  AttendanceRecord,
  FineInvoice,
  Laboratory,
  PaymentTransaction,
  Session,
  UserProfile,
} from '../../../types/models';
import { MONTHS_SHORT_ID, parseJakartaDate } from '../../../utils/dateUtils';
import {
  getLaboratoryActivitySummary,
  isSessionInLaboratory,
} from '../../maps/labActivityUtils';

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type DashboardPeriod = 'daily' | 'weekly' | 'monthly';

export interface PeriodRange {
  period: DashboardPeriod;
  label: string;
  rangeText: string;
  startMs: number;
  endMs: number;
}

export type LabActivityStatus = 'ACTIVE' | 'UPCOMING' | 'IDLE';

export interface LabOverviewItem {
  laboratory: Laboratory;
  status: LabActivityStatus;
  statusLabel: string;
  studentCount: number;
  assistantCount: number;
  assistantNames: string[];
  ongoingSession: Session | null;
  nextSession: Session | null;
}

export interface LabHistoryItem {
  session: Session;
  laboratoryName: string;
  presentCount: number;
}

export interface FinanceSummary {
  totalInvoices: number;
  paidInvoicesCount: number;
  unpaidInvoicesCount: number;
  pendingInvoicesCount: number;
  failedInvoicesCount: number;
  waivedInvoicesCount: number;
  totalFineAmount: number;
  paidAmount: number;
  unpaidAmount: number;
  totalTransactions: number;
  successTransactionsCount: number;
  pendingTransactionsCount: number;
  failedTransactionsCount: number;
  filteredInvoices: FineInvoice[];
  filteredTransactions: PaymentTransaction[];
}

export interface AslabDashboardData {
  periodRange: PeriodRange;
  totalLabs: number;
  activeLabsCount: number;
  upcomingLabsCount: number;
  idleLabsCount: number;
  assignedStudentsCount: number;
  totalStudentsCount: number;
  assignedAsprakCount: number;
  totalAsprakCount: number;
  labOverviews: LabOverviewItem[];
  ongoingSessions: Session[];
  nextSession: Session | null;
  upcomingSessions: Session[];
  sessionHistory: LabHistoryItem[];
  finance: FinanceSummary;
}

/**
 * Menghitung epoch milidetik awal hari (00:00:00.000) dalam zona waktu WIB (UTC+7).
 * - Tugas: Mengonversi tahun, bulan, dan tanggal ke timestamp UTC yang dikoreksi offset Jakarta.
 * - Mengurus: Kalkulasi batas awal tanggal berbasis waktu lokal Jakarta.
 * - Berkaitan dengan: `getJakartaPeriodRange` dan `parseToJakartaEpochMs`.
 */
const wibDateStartMs = (year: number, monthIndex: number, day: number): number =>
  Date.UTC(year, monthIndex, day, 0, 0, 0, 0) - JAKARTA_OFFSET_MS;

/**
 * Memformat timestamp milidetik menjadi string tanggal singkat berbahasa Indonesia.
 * - Tugas: Mengurai timestamp ke bagian tanggal Jakarta dan menyusunnya dalam format `D MMM YYYY`.
 * - Mengurus: Representasi teks tanggal singkat untuk label rentang periode dashboard.
 * - Berkaitan dengan: `parseJakartaDate`, `MONTHS_SHORT_ID`, dan `getJakartaPeriodRange`.
 */
const formatShortJakartaDate = (ms: number): string => {
  const parts = parseJakartaDate(ms);
  if (!parts) return '-';
  return `${parts.day} ${MONTHS_SHORT_ID[parts.monthIndex]} ${parts.year}`;
};

/**
 * Menghasilkan rentang waktu awal-akhir (WIB) untuk filter Harian, Mingguan, atau Bulanan.
 * - Tugas: Menentukan `startMs`, `endMs`, label, dan teks rentang tanggal berdasarkan `period` dan `nowMs`.
 * - Mengurus: Objek `PeriodRange` untuk penyaringan riwayat sesi dan transaksi keuangan.
 * - Berkaitan dengan: `AslabDashboardSection`, `buildAslabDashboardData`, dan `dateUtils`.
 */
export const getJakartaPeriodRange = (
  period: DashboardPeriod,
  nowMs: number = Date.now()
): PeriodRange => {
  const nowParts = parseJakartaDate(nowMs);
  if (!nowParts) {
    return {
      period,
      label: 'Hari Ini',
      rangeText: '-',
      startMs: nowMs,
      endMs: nowMs,
    };
  }

  const todayStartMs = wibDateStartMs(
    nowParts.year,
    nowParts.monthIndex,
    nowParts.day
  );

  if (period === 'daily') {
    const endMs = todayStartMs + DAY_MS - 1;
    return {
      period,
      label: 'Harian',
      rangeText: `${formatShortJakartaDate(todayStartMs)} WIB`,
      startMs: todayStartMs,
      endMs,
    };
  }

  if (period === 'weekly') {
    const mondayOffset = nowParts.weekdayIndex === 0 ? 6 : nowParts.weekdayIndex - 1;
    const startMs = todayStartMs - mondayOffset * DAY_MS;
    const endMs = startMs + 7 * DAY_MS - 1;
    return {
      period,
      label: 'Mingguan',
      rangeText: `${formatShortJakartaDate(startMs)} - ${formatShortJakartaDate(endMs)}`,
      startMs,
      endMs,
    };
  }

  const startMs = wibDateStartMs(nowParts.year, nowParts.monthIndex, 1);
  const nextMonthStartMs = wibDateStartMs(nowParts.year, nowParts.monthIndex + 1, 1);
  const endMs = nextMonthStartMs - 1;

  return {
    period,
    label: 'Bulanan',
    rangeText: `${MONTHS_SHORT_ID[nowParts.monthIndex]} ${nowParts.year}`,
    startMs,
    endMs,
  };
};

/**
 * Mengonversi berbagai format input waktu (string tanggal, epoch angka, atau objek tanggal) ke epoch ms WIB.
 * - Tugas: Menormalkan nilai waktu dari dokumen Firestore atau string tanggal menjadi milidetik yang seragam.
 * - Mengurus: Parsing tanggal string `YYYY-MM-DD`, ISO timestamp, maupun Firestore Timestamp.
 * - Berkaitan dengan: `isWithinPeriod`, `sessionTimestampMs`, dan `parseJakartaDate`.
 */
const parseToJakartaEpochMs = (input: unknown): number | null => {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}$/.test(trimmed)) {
      const parts = parseJakartaDate(trimmed);
      return parts ? wibDateStartMs(parts.year, parts.monthIndex, parts.day) : null;
    }
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? null : parsed;
  }

  if (typeof input === 'number' && Number.isFinite(input)) {
    return input;
  }

  const parts = parseJakartaDate(input);
  if (!parts) return null;
  return (
    Date.UTC(
      parts.year,
      parts.monthIndex,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second
    ) - JAKARTA_OFFSET_MS
  );
};

/**
 * Mengecek apakah suatu timestamp berada di dalam rentang periode dashboard yang dipilih.
 * - Tugas: Mengonversi `input` ke epoch ms lalu membandingkannya dengan `range.startMs` dan `range.endMs`.
 * - Mengurus: Validasi rentang waktu untuk penyaringan sesi, tagihan, dan transaksi.
 * - Berkaitan dengan: `buildAslabDashboardData` dan `getJakartaPeriodRange`.
 */
export const isWithinPeriod = (input: unknown, range: PeriodRange): boolean => {
  const ms = parseToJakartaEpochMs(input);
  if (ms === null) return false;
  return ms >= range.startMs && ms <= range.endMs;
};

/**
 * Menghitung timestamp mulai sesi praktikum dalam milidetik (WIB) untuk keperluan pengurutan.
 * - Tugas: Menggabungkan `session.date` dan `session.startTime` menjadi epoch ms, dengan fallback ke `createdAt`.
 * - Mengurus: Data jadwal `Session` agar dapat diurutkan secara kronologis.
 * - Berkaitan dengan: `buildAslabDashboardData` dan `parseJakartaDate`.
 */
const sessionTimestampMs = (session: Session): number => {
  const parts = parseJakartaDate(session.date);
  if (!parts) return parseToJakartaEpochMs(session.createdAt) ?? 0;
  const [hourStr, minStr] = (session.startTime || '00:00').split(':');
  const hour = Number(hourStr);
  const minute = Number(minStr);
  return (
    Date.UTC(
      parts.year,
      parts.monthIndex,
      parts.day,
      Number.isFinite(hour) ? hour : 0,
      Number.isFinite(minute) ? minute : 0
    ) - JAKARTA_OFFSET_MS
  );
};

/**
 * Memformat nominal angka menjadi string mata uang Rupiah (`Rp ...`).
 * - Tugas: Membulatkan angka aman dan memformat pemisah ribuan sesuai lokal Indonesia (`id-ID`).
 * - Mengurus: Tampilan nominal denda dan pendapatan keuangan pada UI dashboard.
 * - Berkaitan dengan: `AslabDashboardSection`.
 */
export const formatRupiah = (amount: number): string => {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
};

/**
 * Membangun seluruh ringkasan data Dashboard Aslab dari state realtime Firestore.
 * - Tugas: Mengagregasi status laboratorium, jumlah praktikan/asprak, sesi aktif/mendatang, riwayat sesi, serta ringkasan tagihan dan pembayaran.
 * - Mengurus: Koleksi data `laboratories`, `sessions`, `students`, `asprakUsers`, `attendanceList`, `invoices`, dan `transactions` sesuai `period`.
 * - Berkaitan dengan: `AslabDashboardSection`, `labActivityUtils`, dan `getJakartaPeriodRange`.
 */
export const buildAslabDashboardData = (params: {
  laboratories: Laboratory[];
  sessions: Session[];
  students: UserProfile[];
  asprakUsers: UserProfile[];
  attendanceList: AttendanceRecord[];
  invoices: FineInvoice[];
  transactions: PaymentTransaction[];
  period: DashboardPeriod;
  nowMs?: number;
}): AslabDashboardData => {
  const {
    laboratories,
    sessions,
    students,
    asprakUsers,
    attendanceList,
    invoices,
    transactions,
    period,
    nowMs = Date.now(),
  } = params;

  const periodRange = getJakartaPeriodRange(period, nowMs);

  const asprakNameMap = new Map<string, string>();
  asprakUsers.forEach((user) => {
    if (user.uid) asprakNameMap.set(user.uid, user.name || user.email || user.uid);
  });

  const uniqueStudentIds = new Set<string>();
  const uniqueAssistantIds = new Set<string>();

  let activeLabsCount = 0;
  let upcomingLabsCount = 0;
  let idleLabsCount = 0;

  const labOverviews: LabOverviewItem[] = laboratories.map((lab) => {
    const labStudents = Array.isArray(lab.studentIds) ? lab.studentIds : [];
    const labAssistants = Array.isArray(lab.assistantIds) ? lab.assistantIds : [];

    labStudents.forEach((id) => id && uniqueStudentIds.add(id));
    labAssistants.forEach((id) => id && uniqueAssistantIds.add(id));

    const summary = getLaboratoryActivitySummary(lab, sessions, nowMs);

    let status: LabActivityStatus = 'IDLE';
    let statusLabel = 'Tidak Ada Sesi';

    if (summary.ongoingSession) {
      status = 'ACTIVE';
      statusLabel = 'Berlangsung';
      activeLabsCount += 1;
    } else if (summary.nextSession) {
      status = 'UPCOMING';
      statusLabel = 'Akan Datang';
      upcomingLabsCount += 1;
    } else {
      idleLabsCount += 1;
    }

    return {
      laboratory: lab,
      status,
      statusLabel,
      studentCount: labStudents.length,
      assistantCount: labAssistants.length,
      assistantNames: labAssistants.map(
        (uid) => asprakNameMap.get(uid) ?? 'Asprak'
      ),
      ongoingSession: summary.ongoingSession,
      nextSession: summary.nextSession,
    };
  });

  const ongoingSessions = sessions
    .filter((s) => s.status === 'ACTIVE')
    .sort((a, b) => sessionTimestampMs(a) - sessionTimestampMs(b));

  const upcomingSessions = sessions
    .filter(
      (s) =>
        s.status === 'PENDING' &&
        sessionTimestampMs(s) >= nowMs - 2 * 60 * 60 * 1000
    )
    .sort((a, b) => sessionTimestampMs(a) - sessionTimestampMs(b));

  const nextSession = upcomingSessions[0] ?? null;

  const attendanceCountBySession = new Map<string, number>();
  attendanceList.forEach((record) => {
    if (record.status === 'Hadir') {
      attendanceCountBySession.set(
        record.sessionId,
        (attendanceCountBySession.get(record.sessionId) ?? 0) + 1
      );
    }
  });

  /**
   * Menentukan nama laboratorium yang ditampilkan pada riwayat sesi.
   * - Tugas: Mengambil `laboratoryName` pada sesi, atau mencocokkan sesi ke daftar lab, dengan fallback ke nama ruangan.
   * - Mengurus: Resolusi nama laboratorium untuk item `LabHistoryItem`.
   * - Berkaitan dengan: `isSessionInLaboratory` dan `buildAslabDashboardData`.
   */
  const resolveLabName = (session: Session): string => {
    if (session.laboratoryName?.trim()) return session.laboratoryName.trim();
    const matchedLab = laboratories.find((lab) => isSessionInLaboratory(session, lab));
    return matchedLab?.name ?? (session.room || '-');
  };

  const sessionHistory: LabHistoryItem[] = sessions
    .filter((session) => isWithinPeriod(session.date || session.createdAt, periodRange))
    .sort((a, b) => sessionTimestampMs(b) - sessionTimestampMs(a))
    .map((session) => ({
      session,
      laboratoryName: resolveLabName(session),
      presentCount: attendanceCountBySession.get(session.id) ?? 0,
    }));

  const filteredInvoices = invoices.filter((inv) =>
    isWithinPeriod(inv.paidAt || inv.createdAt, periodRange)
  );
  const filteredTransactions = transactions.filter((tx) =>
    isWithinPeriod(tx.paidAt || tx.createdAt, periodRange)
  );

  let paidInvoicesCount = 0;
  let unpaidInvoicesCount = 0;
  let pendingInvoicesCount = 0;
  let failedInvoicesCount = 0;
  let waivedInvoicesCount = 0;
  let totalFineAmount = 0;
  let paidAmount = 0;
  let unpaidAmount = 0;

  filteredInvoices.forEach((inv) => {
    const amount = Number.isFinite(inv.amount) ? inv.amount : 0;
    if (inv.status !== 'WAIVED') {
      totalFineAmount += amount;
    }

    switch (inv.status) {
      case 'PAID':
        paidInvoicesCount += 1;
        paidAmount += amount;
        break;
      case 'PENDING':
        pendingInvoicesCount += 1;
        unpaidAmount += amount;
        break;
      case 'FAILED':
        failedInvoicesCount += 1;
        unpaidAmount += amount;
        break;
      case 'WAIVED':
        waivedInvoicesCount += 1;
        break;
      case 'UNPAID':
      default:
        unpaidInvoicesCount += 1;
        unpaidAmount += amount;
        break;
    }
  });

  let successTransactionsCount = 0;
  let pendingTransactionsCount = 0;
  let failedTransactionsCount = 0;

  filteredTransactions.forEach((tx) => {
    if (tx.status === 'success') successTransactionsCount += 1;
    else if (tx.status === 'failed') failedTransactionsCount += 1;
    else pendingTransactionsCount += 1;
  });

  return {
    periodRange,
    totalLabs: laboratories.length,
    activeLabsCount,
    upcomingLabsCount,
    idleLabsCount,
    assignedStudentsCount: uniqueStudentIds.size,
    totalStudentsCount: students.length,
    assignedAsprakCount: uniqueAssistantIds.size,
    totalAsprakCount: asprakUsers.length,
    labOverviews,
    ongoingSessions,
    nextSession,
    upcomingSessions,
    sessionHistory,
    finance: {
      totalInvoices: filteredInvoices.length,
      paidInvoicesCount,
      unpaidInvoicesCount,
      pendingInvoicesCount,
      failedInvoicesCount,
      waivedInvoicesCount,
      totalFineAmount,
      paidAmount,
      unpaidAmount,
      totalTransactions: filteredTransactions.length,
      successTransactionsCount,
      pendingTransactionsCount,
      failedTransactionsCount,
      filteredInvoices,
      filteredTransactions,
    },
  };
};
