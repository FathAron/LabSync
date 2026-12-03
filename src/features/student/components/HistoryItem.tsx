import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, theme } from '../../../styles/theme';
import type { HistoryEntry } from '../types';
import { formatDateID, formatTimeWIB } from '../studentUtils';
import { formatDisplayClass } from '../../../utils/classUtils';
import StatusBadge from '../../../components/StatusBadge';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/**
 * Menampilkan satu baris detail riwayat kehadiran dengan ikon dan teks.
 *
 * - **Tugas**: Merender ikon kecil di samping teks informasi riwayat (tanggal, jam, ruangan, atau catatan).
 * - **Mengurus**: Tampilan UI baris detail pada kartu riwayat.
 * - **Berkaitan dengan**: Komponen `HistoryItem` dan ikon `Ionicons`.
 */
const Row = ({ icon, text }: { icon: IconName; text: string }) => (
  <View style={styles.row}>
    <Ionicons
      name={icon}
      size={14}
      color={colors.textMuted}
      style={styles.rowIcon}
    />
    <Text style={styles.rowText}>{text}</Text>
  </View>
);

/**
 * Kartu item untuk menampilkan satu entri riwayat presensi praktikan.
 *
 * - **Tugas**: Menampilkan nama mata kuliah, modul, badge status kehadiran, waktu hadir, keterlambatan, ruangan, dan catatan.
 * - **Mengurus**: Data `record` (`AttendanceInfo`) dan `session` (`SessionInfo`) dari `HistoryEntry` menjadi tampilan kartu.
 * - **Berkaitan dengan**: `Row`, `StatusBadge`, `formatDateID`, `formatTimeWIB`, dan `formatDisplayClass`.
 */
const HistoryItem = ({ record, session }: HistoryEntry) => {
  const title = session ? session.courseName : 'Sesi Praktikum';
  const subtitle = session
    ? [session.moduleCode, session.moduleTitle].filter(Boolean).join(' — ')
    : record.sessionId !== undefined
    ? `ID sesi: ${record.sessionId}`
    : '';

  const dateText = formatDateID(record.timestamp) ?? 'Tanggal tidak valid';
  const timeText = formatTimeWIB(record.timestamp) ?? 'Waktu tidak valid';

  return (
    <View style={styles.card}>
      {/* Header Row: Course & Hadir Badge */}
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>

        <StatusBadge
          status={record.attendanceStatus || (record.status === 'EXCUSED' ? 'EXCUSED' : 'ON_TIME')}
          size="sm"
        />
      </View>

      {/* Details Box */}
      <View style={styles.body}>
        {session && session.className ? (
          <Row icon="people-outline" text={formatDisplayClass(session.className)} />
        ) : null}
        <Row icon="calendar-outline" text={dateText} />
        <Row icon="time-outline" text={`Waktu kehadiran: ${timeText}`} />
        {record.attendanceStatus === 'LATE' &&
        typeof record.lateMinutes === 'number' &&
        record.lateMinutes > 0 ? (
          <Row
            icon="hourglass-outline"
            text={`Keterlambatan: ${record.lateMinutes} menit`}
          />
        ) : null}
        {session && session.room ? (
          <Row icon="location-outline" text={session.room} />
        ) : null}
        {record.notes ? (
          <Row icon="document-text-outline" text={`Catatan: ${record.notes}`} />
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.md,
    ...theme.shadows.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primary,
    lineHeight: 22,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  body: {
    marginTop: spacing.md,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    gap: 5,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowIcon: {
    marginRight: spacing.sm,
  },
  rowText: {
    flex: 1,
    fontSize: 12,
    color: colors.textPrimary,
    lineHeight: 18,
  },
});

export default HistoryItem;
