import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import LeaveRequestModal from '../../src/features/leave/components/LeaveRequestModal';
import LeaveStatusCard from '../../src/features/leave/components/LeaveStatusCard';
import StudentEmptyState from '../../src/features/student/components/StudentEmptyState';

import { useStudentModule } from '../../src/features/student/useStudentModule';
import { useLeave } from '../../src/hooks/useLeave';
import { useApp } from '../../src/context/AppContext';

import type { Session as LeaveSession } from '../../src/types/models';
import type { SessionInfo } from '../../src/features/student/types';

import {
  CONTENT_MAX_WIDTH,
  colors,
  radius,
  spacing,
  theme,
} from '../../src/styles/theme';
import { deriveWeekdayName } from '../../src/utils/dateUtils';

/**
 * Mengonversi nilai waktu atau teks bertipe unknown menjadi string terstandar.
 * - Tugas: Menormalkan string, angka, Date, atau objek Firestore Timestamp (toDate) ke string.
 * - Mengurus: Transformasi data waktu/teks mentah menjadi format string yang aman dipakai.
 * - Berkaitan dengan: Fungsi mapper toLeaveSession di layar perizinan praktikan.
 */
const toText = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const toDate = (value as { toDate?: () => Date }).toDate;
    if (typeof toDate === 'function') {
      return toDate().toISOString();
    }
  }

  return '';
};

/**
 * Mengubah objek SessionInfo dari modul praktikan menjadi tipe Session untuk formulir izin.
 * - Tugas: Memetakan properti sesi dan data mentah (raw) ke struktur LeaveSession yang lengkap.
 * - Mengurus: Data sesi praktikum (jadwal, ruang, asisten, status, dan waktu).
 * - Berkaitan dengan: deriveWeekdayName, SessionInfo, LeaveSession, dan LeaveRequestModal.
 */
const toLeaveSession = (session: SessionInfo): LeaveSession => {
  const raw =
    typeof session.raw === 'object' && session.raw !== null
      ? (session.raw as Partial<LeaveSession>)
      : {};

  const startTime = toText(session.startTime) || raw.startTime || '';
  const endTime = toText(session.endTime) || raw.endTime || '';

  return {
    ...raw,
    id: String(session.id),
    courseName: session.courseName,
    courseCode: raw.courseCode ?? '',
    moduleCode: session.moduleCode,
    moduleTitle: session.moduleTitle,
    className: session.className,
    class: raw.class ?? session.className,
    day: deriveWeekdayName(session.date) || raw.day || '',
    date: toText(session.date) || raw.date || '',
    startTime,
    endTime,
    time: raw.time ?? (startTime && endTime ? `${startTime} - ${endTime} WIB` : ''),
    room: session.room,
    assistantId: raw.assistantId ?? '',
    assistantName: session.assistantName,
    totalStudents: raw.totalStudents ?? 0,
    status: session.status,
    openedAt: raw.openedAt ?? null,
    closedAt: raw.closedAt ?? null,
    notes: raw.notes ?? '',
    createdAt: raw.createdAt ?? '',
    updatedAt: raw.updatedAt ?? '',
  };
};

/**
 * Layar pengajuan izin praktikum dan riwayat status perizinan untuk praktikan.
 * - Tugas: Menampilkan informasi kebijakan izin, tombol buat pengajuan baru, filter status, dan daftar izin.
 * - Mengurus: State modalVisible, statusFilter, daftar filteredRequests, serta availableSessions.
 * - Berkaitan dengan: useApp, useStudentModule, useLeave, LeaveRequestModal, dan LeaveStatusCard.
 */
const LeaveScreen = () => {
  const { currentUser } = useApp();
  const { student, mySessions } = useStudentModule();

  const {
    leaveRequests,
    pendingCount,
    loading,
    submitting,
    submitLeaveRequest,
  } = useLeave();

  const [modalVisible, setModalVisible] = useState(false);
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'
  >('ALL');

  const filteredRequests = useMemo(() => {
    if (statusFilter === 'ALL') return leaveRequests;
    return leaveRequests.filter((item) => item.status === statusFilter);
  }, [leaveRequests, statusFilter]);

  const availableSessions = useMemo(
    () => mySessions.filter((s) => s.status !== 'CLOSED').map(toLeaveSession),
    [mySessions]
  );

  if (!student || currentUser?.role !== 'student') {
    return (
      <StudentEmptyState
        icon="person-outline"
        title="Identitas Praktikan Belum Tersedia"
        message="Silakan masuk menggunakan akun praktikan."
      />
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={filteredRequests}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <LeaveStatusCard request={item} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            {/* Info & Policy Card */}
            <View style={styles.infoCard}>
              <View style={styles.infoHeader}>
                <View style={styles.infoIconBadge}>
                  <Ionicons
                    name="document-text-outline"
                    size={20}
                    color={colors.tealDark}
                  />
                </View>
                <Text style={styles.infoTitle}>Pengajuan Izin Praktikum</Text>
              </View>

              <Text style={styles.infoDescription}>
                Ajukan izin apabila tidak dapat menghadiri sesi praktikum.
                Sistem AI akan menganalisis alasan sebagai informasi pendukung.
                Keputusan sepenuhnya ditentukan oleh asisten.
              </Text>

              <View style={styles.pendingContainer}>
                <Text style={styles.pendingLabel}>Menunggu Pemeriksaan Asisten</Text>
                <View style={styles.pendingBadge}>
                  <Text style={styles.pendingCount}>{pendingCount}</Text>
                </View>
              </View>
            </View>

            {/* Create Leave Button */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Buat pengajuan izin baru"
              style={({ pressed }) => [
                styles.addButton,
                pressed && styles.pressed,
              ]}
              onPress={() => setModalVisible(true)}
            >
              <Ionicons name="add-circle-outline" size={20} color="#FFFFFF" />
              <Text style={styles.addButtonText}>Buat Pengajuan Izin Baru</Text>
            </Pressable>

            {/* Status Filter Chips */}
            <View style={styles.filterRow}>
              {[
                { key: 'ALL' as const, label: `Semua (${leaveRequests.length})` },
                { key: 'PENDING' as const, label: `Menunggu (${pendingCount})` },
                {
                  key: 'APPROVED' as const,
                  label: `Disetujui (${leaveRequests.filter((r) => r.status === 'APPROVED').length})`,
                },
                {
                  key: 'REJECTED' as const,
                  label: `Ditolak (${leaveRequests.filter((r) => r.status === 'REJECTED').length})`,
                },
              ].map((opt) => {
                const active = statusFilter === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    accessibilityRole="button"
                    onPress={() => setStatusFilter(opt.key)}
                    style={[
                      styles.filterPill,
                      active ? styles.filterPillActive : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        active ? styles.filterPillTextActive : null,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Section Header */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Riwayat Pengajuan Izin</Text>
              <Text style={styles.sectionSubtitle}>
                {filteredRequests.length} Pengajuan
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <View style={styles.emptyContainer}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.emptyText}>Memuat riwayat pengajuan...</Text>
            </View>
          ) : (
            <View style={styles.emptyContainer}>
              <Ionicons
                name="document-outline"
                size={40}
                color={colors.textMuted}
              />
              <Text style={styles.emptyTitle}>
                {statusFilter === 'ALL'
                  ? 'Belum Ada Pengajuan Izin'
                  : 'Tidak Ada Pengajuan Sesuai Filter'}
              </Text>
              <Text style={styles.emptyText}>
                {statusFilter === 'ALL'
                  ? 'Riwayat pengajuan izin praktikum Anda akan muncul di sini setelah dikirimkan.'
                  : 'Coba ubah filter status di atas untuk melihat pengajuan lainnya.'}
              </Text>
            </View>
          )
        }
      />

      <LeaveRequestModal
        visible={modalVisible}
        sessions={availableSessions}
        submitting={submitting}
        onClose={() => setModalVisible(false)}
        onSubmit={submitLeaveRequest}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    backgroundColor: colors.background,
  },
  listContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl * 2,
    flexGrow: 1,
  },
  headerBlock: {
    marginBottom: spacing.sm,
  },
  infoCard: {
    backgroundColor: colors.surface,
    padding: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
    ...theme.shadows.card,
  },
  infoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  infoIconBadge: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.tealSoft,
    borderWidth: 1,
    borderColor: '#99F6E4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primary,
    flex: 1,
  },
  infoDescription: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
    marginTop: spacing.sm,
  },
  pendingContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    paddingTop: spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  pendingLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  pendingBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warning,
  },
  pendingCount: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.warningDark,
  },
  addButton: {
    backgroundColor: colors.accent,
    paddingVertical: 13,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
    ...theme.shadows.button,
  },
  addButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: spacing.md,
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primary,
  },
  sectionSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
    gap: spacing.xs,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.primary,
    marginTop: spacing.xs,
  },
  emptyText: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    maxWidth: 300,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.85,
  },
});

export default LeaveScreen;
