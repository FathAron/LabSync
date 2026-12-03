import {
  formatClock,
  getJakartaParts,
} from '../student/studentUtils';

import type {
  Laboratory,
  LaboratoryActivitySummary,
  Session,
} from '../../types/models';

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Menormalkan teks dengan menghapus spasi di tepi dan mengubahnya ke huruf kecil.
 * - **Mengurus**: Pembersihan nilai string untuk perbandingan nama ruangan yang konsisten.
 * - **Berkaitan dengan**: Fungsi pencocokan sesi `isSessionInLaboratory`.
 */
const normalizeText = (value: string): string =>
  value.trim().toLowerCase();

/**
 * Memeriksa apakah suatu sesi praktikum berlangsung di laboratorium tertentu berdasarkan ID atau nama ruang.
 * - **Mengurus**: Data relasi antara entitas `Session` dan `Laboratory`.
 * - **Berkaitan dengan**: `getLaboratoryActivitySummary` serta tipe model `Session` dan `Laboratory`.
 */
export const isSessionInLaboratory = (
  session: Session,
  laboratory: Laboratory
): boolean => {
  if (session.laboratoryId?.trim()) {
    return session.laboratoryId.trim() === laboratory.id;
  }

  return (
    normalizeText(session.room) ===
    normalizeText(laboratory.name)
  );
};

/**
 * Mengonversi tanggal dan jam sesi menjadi timestamp milidetik UTC berdasarkan zona waktu Jakarta (WIB).
 * - **Mengurus**: Parsing tanggal dan waktu string sesi menjadi angka milidetik yang valid atau `null`.
 * - **Berkaitan dengan**: `getJakartaParts`, `formatClock` dari `studentUtils`, serta `sessionStartMs` dan `sessionEndMs`.
 */
const parseSessionTimeMs = (
  dateStr: string,
  timeStr: string
): number | null => {
  const parts = getJakartaParts(dateStr);
  const clock = formatClock(timeStr);

  if (!parts || !clock) {
    return null;
  }

  const [hour, minute] = clock.split(':').map(Number);

  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return null;
  }

  return (
    Date.UTC(parts.year, parts.monthIndex, parts.day, hour, minute) -
    JAKARTA_OFFSET_MS
  );
};

/**
 * Mengambil waktu mulai sesi dalam milidetik, atau nilai maksimum aman jika waktu tidak valid.
 * - **Mengurus**: Data `date` dan `startTime` dari objek `Session` untuk kebutuhan pengurutan.
 * - **Berkaitan dengan**: `parseSessionTimeMs` dan `getLaboratoryActivitySummary`.
 */
const sessionStartMs = (session: Session): number =>
  parseSessionTimeMs(session.date, session.startTime) ??
  Number.MAX_SAFE_INTEGER;

/**
 * Mengambil waktu selesai sesi dalam milidetik, atau nilai maksimum aman jika waktu tidak valid.
 * - **Mengurus**: Data `date` dan `endTime` dari objek `Session` untuk filter sesi aktif/mendatang.
 * - **Berkaitan dengan**: `parseSessionTimeMs` dan `getLaboratoryActivitySummary`.
 */
const sessionEndMs = (session: Session): number =>
  parseSessionTimeMs(session.date, session.endTime) ??
  Number.MAX_SAFE_INTEGER;

/**
 * Menyusun ringkasan aktivitas laboratorium meliputi sesi yang sedang berjalan dan daftar sesi berikutnya.
 * - **Mengurus**: Pemfilteran serta pengurutan daftar `Session` milik satu `Laboratory` berdasarkan status dan waktu.
 * - **Berkaitan dengan**: `isSessionInLaboratory`, `buildLaboratoryListItems` di `mapFilterUtils`, dan `LaboratoryMapsView`.
 */
export const getLaboratoryActivitySummary = (
  laboratory: Laboratory,
  sessions: Session[],
  nowMs: number = Date.now()
): LaboratoryActivitySummary => {
  const matched = sessions.filter((session) =>
    isSessionInLaboratory(session, laboratory)
  );

  const activeSessions = matched
    .filter((session) => session.status === 'ACTIVE')
    .sort((a, b) => {
      const aInWindow =
        sessionStartMs(a) <= nowMs && nowMs <= sessionEndMs(a);
      const bInWindow =
        sessionStartMs(b) <= nowMs && nowMs <= sessionEndMs(b);

      if (aInWindow !== bInWindow) {
        return aInWindow ? -1 : 1;
      }

      return sessionStartMs(a) - sessionStartMs(b);
    });

  const ongoingSession = activeSessions[0] ?? null;

  const upcomingSessions = matched
    .filter(
      (session) =>
        session.status === 'PENDING' &&
        session.id !== ongoingSession?.id &&
        sessionEndMs(session) >= nowMs
    )
    .sort((a, b) => sessionStartMs(a) - sessionStartMs(b));

  const nextSession = upcomingSessions[0] ?? null;

  return {
    laboratory,
    ongoingSession,
    nextSession,
    upcomingSessions,
  };
};

/**
 * Memformat jarak dalam satuan meter menjadi string ramah baca (`m` atau `km`).
 * - **Mengurus**: Nilai numerik jarak dan validasinya sebelum ditampilkan ke UI.
 * - **Berkaitan dengan**: `LaboratoryMapsView` pada tampilan daftar dan detail jarak laboratorium.
 */
export const formatDistanceMeters = (
  meters: number
): string => {
  if (!Number.isFinite(meters) || meters < 0) {
    return '-';
  }

  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }

  return `${(meters / 1000).toFixed(2)} km`;
};
