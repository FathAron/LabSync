import React, { useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import EmptyState from '../../../components/EmptyState';
import StatusBadge from '../../../components/StatusBadge';
import { colors, radius, spacing, theme } from '../../../styles/theme';
import type {
  AttendanceRecord,
  FineInvoice,
  Laboratory,
  PaymentTransaction,
  Session,
  UserProfile,
} from '../../../types/models';
import {
  buildAslabDashboardData,
  formatRupiah,
  type DashboardPeriod,
  type LabActivityStatus,
} from '../utils/dashboardUtils';

interface AslabDashboardSectionProps {
  laboratories: Laboratory[];
  sessions: Session[];
  students: UserProfile[];
  asprakUsers: UserProfile[];
  attendanceList: AttendanceRecord[];
  invoices: FineInvoice[];
  transactions: PaymentTransaction[];
  loading?: boolean;
}

const PERIOD_OPTIONS: { key: DashboardPeriod; label: string }[] = [
  { key: 'daily', label: 'Harian' },
  { key: 'weekly', label: 'Mingguan' },
  { key: 'monthly', label: 'Bulanan' },
];

const LAB_STATUS_STYLE: Record<
  LabActivityStatus,
  { bg: string; fg: string; dot: string }
> = {
  ACTIVE: { bg: colors.successSoft, fg: colors.successDark, dot: colors.success },
  UPCOMING: { bg: colors.warningSoft, fg: colors.warningDark, dot: colors.warning },
  IDLE: { bg: colors.neutralSoft, fg: colors.neutralDark, dot: colors.neutral },
};

const INVOICE_STATUS_META: Record<
  FineInvoice['status'],
  { label: string; bg: string; fg: string }
> = {
  PAID: { label: 'Lunas', bg: colors.successSoft, fg: colors.successDark },
  PENDING: { label: 'Menunggu', bg: colors.warningSoft, fg: colors.warningDark },
  UNPAID: { label: 'Belum Bayar', bg: colors.dangerSoft, fg: colors.dangerDark },
  FAILED: { label: 'Gagal', bg: colors.dangerSoft, fg: colors.dangerDark },
  WAIVED: { label: 'Dibebaskan', bg: colors.neutralSoft, fg: colors.neutralDark },
};

/**
 * Komponen utama bagian Dashboard Aslab untuk memantau keberlangsungan praktikum secara realtime.
 * - Tugas: Menampilkan ringkasan metrik lab, keuangan denda, jadwal sesi aktif/mendatang, status lab, serta riwayat sesi.
 * - Mengurus: State filter periode (`period`) dan kalkulasi data teragregasi via `buildAslabDashboardData`.
 * - Berkaitan dengan: `dashboardUtils`, `StatusBadge`, `EmptyState`, dan screen dashboard Aslab.
 */
export const AslabDashboardSection: React.FC<AslabDashboardSectionProps> = ({
  laboratories,
  sessions,
  students,
  asprakUsers,
  attendanceList,
  invoices,
  transactions,
  loading = false,
}) => {
  const [period, setPeriod] = useState<DashboardPeriod>('weekly');

  const dashboard = useMemo(
    () =>
      buildAslabDashboardData({
        laboratories,
        sessions,
        students,
        asprakUsers,
        attendanceList,
        invoices,
        transactions,
        period,
      }),
    [
      laboratories,
      sessions,
      students,
      asprakUsers,
      attendanceList,
      invoices,
      transactions,
      period,
    ]
  );

  if (loading) {
    return (
      <View style={styles.loadingWrap}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Memuat dashboard laboratorium...</Text>
      </View>
    );
  }

  const { finance } = dashboard;
  const unpaidCount =
    finance.unpaidInvoicesCount +
    finance.pendingInvoicesCount +
    finance.failedInvoicesCount;

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      {/* FILTER PERIODE (WIB) */}
      <View style={styles.filterCard}>
        <View style={styles.filterHeader}>
          <View style={styles.filterTitleWrap}>
            <Text style={styles.filterTitle}>Dashboard Keberlangsungan Lab</Text>
            <Text style={styles.filterSubtitle}>
              Periode {dashboard.periodRange.label}: {dashboard.periodRange.rangeText}
            </Text>
          </View>
          <View style={styles.realtimeBadge}>
            <View style={styles.realtimeDot} />
            <Text style={styles.realtimeText}>Realtime</Text>
          </View>
        </View>

        <View style={styles.periodRow}>
          {PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.key;
            return (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                onPress={() => setPeriod(opt.key)}
                style={[
                  styles.periodButton,
                  active && styles.periodButtonActive,
                ]}
              >
                <Text
                  style={[
                    styles.periodButtonText,
                    active && styles.periodButtonTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* STATISTIK UTAMA */}
      <View style={styles.metricsGrid}>
        <View style={[styles.metricCard, styles.metricLab]}>
          <Ionicons name="business-outline" size={18} color={colors.tealDark} />
          <Text style={[styles.metricValue, { color: colors.tealDark }]}>
            {dashboard.totalLabs}
          </Text>
          <Text style={styles.metricLabel}>Laboratorium</Text>
          <Text style={styles.metricHint}>
            {dashboard.activeLabsCount} aktif • {dashboard.upcomingLabsCount} terjadwal
          </Text>
        </View>

        <View style={[styles.metricCard, styles.metricStudent]}>
          <Ionicons name="school-outline" size={18} color={colors.accentDark} />
          <Text style={[styles.metricValue, { color: colors.accentDark }]}>
            {dashboard.assignedStudentsCount}
          </Text>
          <Text style={styles.metricLabel}>Praktikan Lab</Text>
          <Text style={styles.metricHint}>
            dari {dashboard.totalStudentsCount} akun praktikan
          </Text>
        </View>

        <View style={[styles.metricCard, styles.metricAsprak]}>
          <Ionicons name="people-outline" size={18} color={colors.primary} />
          <Text style={[styles.metricValue, { color: colors.primary }]}>
            {dashboard.assignedAsprakCount}
          </Text>
          <Text style={styles.metricLabel}>Asprak Bertugas</Text>
          <Text style={styles.metricHint}>
            dari {dashboard.totalAsprakCount} akun Asprak
          </Text>
        </View>
      </View>

      {/* RINGKASAN KEUANGAN DENDA */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleWrap}>
            <Ionicons name="wallet-outline" size={18} color={colors.primary} />
            <Text style={styles.sectionTitle}>
              Ringkasan Keuangan ({dashboard.periodRange.label})
            </Text>
          </View>
          <Text style={styles.sectionBadge}>{finance.totalInvoices} Tagihan</Text>
        </View>

        <View style={styles.financeGrid}>
          <View style={[styles.financeBox, styles.financePaidBox]}>
            <Text style={styles.financeBoxLabel}>Pendapatan Lunas</Text>
            <Text style={[styles.financeBoxValue, { color: colors.successDark }]}>
              {formatRupiah(finance.paidAmount)}
            </Text>
            <Text style={styles.financeBoxSub}>
              {finance.paidInvoicesCount} tagihan PAID
            </Text>
          </View>

          <View style={[styles.financeBox, styles.financeUnpaidBox]}>
            <Text style={styles.financeBoxLabel}>Belum Dibayar</Text>
            <Text style={[styles.financeBoxValue, { color: colors.dangerDark }]}>
              {formatRupiah(finance.unpaidAmount)}
            </Text>
            <Text style={styles.financeBoxSub}>
              {unpaidCount} tagihan tertunggak
            </Text>
          </View>
        </View>

        <View style={styles.financeMetaRow}>
          <Text style={styles.financeMetaText}>
            Total Nominal Denda: <Text style={styles.bold}>{formatRupiah(finance.totalFineAmount)}</Text>
          </Text>
          <Text style={styles.financeMetaText}>
            Transaksi Midtrans: <Text style={styles.bold}>{finance.totalTransactions}</Text> (
            {finance.successTransactionsCount} sukses, {finance.pendingTransactionsCount} pending,{' '}
            {finance.failedTransactionsCount} gagal)
          </Text>
        </View>

        {finance.filteredInvoices.length > 0 ? (
          <View style={styles.subList}>
            {finance.filteredInvoices.slice(0, 5).map((inv) => {
              const badge = INVOICE_STATUS_META[inv.status];
              return (
                <View key={inv.id} style={styles.subListRow}>
                  <View style={styles.subListMain}>
                    <Text style={styles.subListTitle} numberOfLines={1}>
                      {inv.studentName || inv.studentNim} • {inv.courseCode || inv.laboratoryName}
                    </Text>
                    <Text style={styles.subListMeta} numberOfLines={1}>
                      {inv.sessionTitle || inv.laboratoryName} • Terlambat {inv.lateMinutes} mnt
                    </Text>
                  </View>
                  <View style={styles.subListRight}>
                    <Text style={styles.amountText}>{formatRupiah(inv.amount)}</Text>
                    <StatusBadge
                      label={badge.label}
                      bg={badge.bg}
                      fg={badge.fg}
                      size="sm"
                    />
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={styles.emptyInlineText}>
            Belum ada tagihan denda pada periode {dashboard.periodRange.label.toLowerCase()}.
          </Text>
        )}
      </View>

      {/* SESI BERLANGSUNG & BERIKUTNYA */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleWrap}>
            <Ionicons name="pulse-outline" size={18} color={colors.mochaDark} />
            <Text style={styles.sectionTitle}>Aktivitas & Jadwal Praktikum</Text>
          </View>
          <Text style={styles.sectionBadge}>
            {dashboard.ongoingSessions.length} Aktif
          </Text>
        </View>

        <Text style={styles.groupLabel}>Sedang Berlangsung</Text>
        {dashboard.ongoingSessions.length > 0 ? (
          dashboard.ongoingSessions.map((session) => (
            <View key={session.id} style={styles.sessionRow}>
              <View style={styles.sessionInfo}>
                <Text style={styles.sessionTitle} numberOfLines={1}>
                  {session.courseName} ({session.moduleCode})
                </Text>
                <Text style={styles.sessionMeta} numberOfLines={1}>
                  {session.moduleTitle}
                </Text>
                <Text style={styles.sessionMeta}>
                  {session.laboratoryName || session.room} • {session.startTime} - {session.endTime} WIB
                </Text>
                <Text style={styles.sessionMeta}>
                  Asprak: {session.assistantName || '-'}
                </Text>
              </View>
              <StatusBadge status="ACTIVE" size="sm" />
            </View>
          ))
        ) : (
          <Text style={styles.emptyInlineText}>
            Tidak ada sesi praktikum yang sedang berlangsung saat ini.
          </Text>
        )}

        <Text style={[styles.groupLabel, { marginTop: spacing.md }]}>
          Jadwal Berikutnya ({dashboard.upcomingSessions.length})
        </Text>
        {dashboard.upcomingSessions.length > 0 ? (
          dashboard.upcomingSessions.slice(0, 5).map((session, index) => (
            <View
              key={session.id}
              style={[
                styles.sessionRow,
                index === 0 && styles.nextSessionHighlight,
              ]}
            >
              <View style={styles.sessionInfo}>
                <Text style={styles.sessionTitle} numberOfLines={1}>
                  {index === 0 ? 'Berikutnya: ' : ''}
                  {session.courseName} ({session.moduleCode})
                </Text>
                <Text style={styles.sessionMeta} numberOfLines={1}>
                  {session.moduleTitle}
                </Text>
                <Text style={styles.sessionMeta}>
                  {session.date} • {session.startTime} - {session.endTime} WIB •{' '}
                  {session.laboratoryName || session.room}
                </Text>
                <Text style={styles.sessionMeta}>
                  Asprak: {session.assistantName || '-'}
                </Text>
              </View>
              <StatusBadge status="PENDING" size="sm" />
            </View>
          ))
        ) : (
          <Text style={styles.emptyInlineText}>
            Belum ada jadwal sesi mendatang.
          </Text>
        )}
      </View>

      {/* STATUS & DISTRIBUSI LABORATORIUM */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleWrap}>
            <Ionicons name="flask-outline" size={18} color={colors.primary} />
            <Text style={styles.sectionTitle}>Status & Distribusi Laboratorium</Text>
          </View>
          <Text style={styles.sectionBadge}>{dashboard.totalLabs} Lab</Text>
        </View>

        {dashboard.labOverviews.length > 0 ? (
          dashboard.labOverviews.map((item) => {
            const badgeMeta = LAB_STATUS_STYLE[item.status];
            return (
              <View key={item.laboratory.id} style={styles.labRow}>
                <View style={styles.labRowHeader}>
                  <View style={styles.labTitleWrap}>
                    <Text style={styles.labName}>{item.laboratory.name}</Text>
                    <Text style={styles.labCourse}>
                      {item.laboratory.courseCode || '-'} • {item.laboratory.courseName || 'Mata Kuliah'}
                    </Text>
                  </View>
                  <StatusBadge
                    label={item.statusLabel}
                    bg={badgeMeta.bg}
                    fg={badgeMeta.fg}
                    dotColor={badgeMeta.dot}
                    size="sm"
                  />
                </View>

                <Text style={styles.labMeta}>
                  Lokasi: {item.laboratory.locationName || '-'} • Radius {item.laboratory.radiusMeters} m • Grace{' '}
                  {item.laboratory.gracePeriodMinutes ?? 15} mnt
                </Text>
                <Text style={styles.labMeta}>
                  Anggota: {item.studentCount} Praktikan • {item.assistantCount} Asprak
                  {item.assistantNames.length > 0
                    ? ` (${item.assistantNames.join(', ')})`
                    : ''}
                </Text>
              </View>
            );
          })
        ) : (
          <EmptyState
            icon="flask-outline"
            title="Belum Ada Laboratorium"
            message="Tambahkan laboratorium melalui Kelola Lab atau Bulk Insert CSV."
          />
        )}
      </View>

      {/* RIWAYAT KEGIATAN LABORATORIUM */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleWrap}>
            <Ionicons name="time-outline" size={18} color={colors.primary} />
            <Text style={styles.sectionTitle}>
              Riwayat Laboratorium ({dashboard.periodRange.label})
            </Text>
          </View>
          <Text style={styles.sectionBadge}>
            {dashboard.sessionHistory.length} Sesi
          </Text>
        </View>

        {dashboard.sessionHistory.length > 0 ? (
          dashboard.sessionHistory.slice(0, 10).map((item) => (
            <View key={item.session.id} style={styles.historyRow}>
              <View style={styles.historyInfo}>
                <Text style={styles.historyTitle} numberOfLines={1}>
                  {item.laboratoryName} • {item.session.courseName}
                </Text>
                <Text style={styles.historyMeta}>
                  {item.session.date} • {item.session.startTime} - {item.session.endTime} WIB
                </Text>
                <Text style={styles.historyMeta}>
                  Kehadiran: {item.presentCount} / {item.session.totalStudents} praktikan
                </Text>
              </View>
              <StatusBadge status={item.session.status} size="sm" />
            </View>
          ))
        ) : (
          <Text style={styles.emptyInlineText}>
            Tidak ada riwayat sesi pada periode {dashboard.periodRange.label.toLowerCase()}.
          </Text>
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  loadingText: {
    marginTop: spacing.sm,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  filterCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...theme.shadows.card,
  },
  filterHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  filterTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  filterTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primary,
  },
  filterSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  realtimeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  realtimeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.success,
  },
  realtimeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.successDark,
  },
  periodRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  periodButton: {
    flex: 1,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    backgroundColor: colors.background,
    alignItems: 'center',
  },
  periodButtonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  periodButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  periodButtonTextActive: {
    color: colors.primaryText,
  },
  metricsGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metricCard: {
    flex: 1,
    borderRadius: radius.lg,
    padding: spacing.sm + 2,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...theme.shadows.card,
  },
  metricLab: {
    backgroundColor: colors.tealSoft,
    borderColor: colors.sage,
  },
  metricStudent: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.sage,
  },
  metricAsprak: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primaryMuted,
  },
  metricValue: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 4,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  metricHint: {
    fontSize: 10,
    color: colors.textMuted,
    marginTop: 2,
  },
  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...theme.shadows.card,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  sectionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.primary,
  },
  sectionBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.tealDark,
    backgroundColor: colors.tealSoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  financeGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  financeBox: {
    flex: 1,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  financePaidBox: {
    backgroundColor: colors.successSoft,
    borderColor: '#A7F3D0',
  },
  financeUnpaidBox: {
    backgroundColor: colors.dangerSoft,
    borderColor: '#FECDD3',
  },
  financeBoxLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  financeBoxValue: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  financeBoxSub: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  financeMetaRow: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: 2,
  },
  financeMetaText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  bold: {
    fontWeight: '700',
    color: colors.primary,
  },
  subList: {
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  subListRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs + 2,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  subListMain: {
    flex: 1,
  },
  subListTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  subListMeta: {
    fontSize: 11,
    color: colors.textMuted,
  },
  subListRight: {
    alignItems: 'flex-end',
    gap: 3,
  },
  amountText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
  },
  groupLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  sessionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderLight,
    marginBottom: spacing.xs,
  },
  nextSessionHighlight: {
    borderColor: colors.primary,
  },
  sessionInfo: {
    flex: 1,
    gap: 2,
  },
  sessionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  sessionMeta: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  labRow: {
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: 3,
  },
  labRowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  labTitleWrap: {
    flex: 1,
  },
  labName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },
  labCourse: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  labMeta: {
    fontSize: 11,
    color: colors.textMuted,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  historyInfo: {
    flex: 1,
    gap: 2,
  },
  historyTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  historyMeta: {
    fontSize: 11,
    color: colors.textMuted,
  },
  emptyInlineText: {
    fontSize: 12,
    color: colors.textMuted,
    fontStyle: 'italic',
    paddingVertical: spacing.xs,
  },
});

export default AslabDashboardSection;
