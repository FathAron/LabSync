import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import HistoryItem from '../../src/features/student/components/HistoryItem';
import StudentEmptyState from '../../src/features/student/components/StudentEmptyState';

import {
  CONTENT_MAX_WIDTH,
  colors,
  radius,
  spacing,
  theme,
} from '../../src/styles/theme';

import { useStudentModule } from '../../src/features/student/useStudentModule';
import { formatDisplayClass } from '../../src/utils/classUtils';

/**
 * Layar riwayat kehadiran praktikum untuk mahasiswa/praktikan.
 * - Tugas: Menampilkan ringkasan statistik kehadiran, filter status, pencarian teks, dan daftar riwayat presensi.
 * - Mengurus: State searchQuery, statusFilter, serta kalkulasi data counts dan filteredHistory dari historyItems.
 * - Berkaitan dengan: useStudentModule, HistoryItem, StudentEmptyState, dan formatDisplayClass.
 */
const HistoryScreen = () => {
  const { student, historyItems, dataLoading } = useStudentModule();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'on_time' | 'late' | 'excused'
  >('all');

  const counts = useMemo(() => {
    let onTime = 0;
    let late = 0;
    let excused = 0;

    for (const item of historyItems) {
      if (
        item.record.status === 'EXCUSED' ||
        item.record.attendanceStatus === 'EXCUSED'
      ) {
        excused += 1;
      } else if (item.record.attendanceStatus === 'LATE') {
        late += 1;
      } else {
        onTime += 1;
      }
    }

    return { total: historyItems.length, onTime, late, excused };
  }, [historyItems]);

  const filteredHistory = useMemo(() => {
    return historyItems.filter((item) => {
      const isExcused =
        item.record.status === 'EXCUSED' ||
        item.record.attendanceStatus === 'EXCUSED';
      const isLate = !isExcused && item.record.attendanceStatus === 'LATE';
      const isOnTime = !isExcused && !isLate;

      if (statusFilter === 'on_time' && !isOnTime) return false;
      if (statusFilter === 'late' && !isLate) return false;
      if (statusFilter === 'excused' && !isExcused) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      const course = item.session?.courseName?.toLowerCase() ?? '';
      const mod = item.session?.moduleTitle?.toLowerCase() ?? '';
      const notes = item.record.notes?.toLowerCase() ?? '';
      return course.includes(q) || mod.includes(q) || notes.includes(q);
    });
  }, [historyItems, searchQuery, statusFilter]);

  if (dataLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Memuat riwayat presensi...</Text>
      </View>
    );
  }

  if (!student) {
    return (
      <StudentEmptyState
        icon="person-outline"
        title="Identitas Praktikan Belum Tersedia"
        message="Silakan masuk menggunakan akun praktikan untuk melihat riwayat kehadiran."
      />
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={filteredHistory}
        keyExtractor={(item, index) =>
          item.record.id !== undefined
            ? String(item.record.id)
            : `history-${index}`
        }
        renderItem={({ item }) => (
          <HistoryItem record={item.record} session={item.session} />
        )}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            {/* Stat Summary Box */}
            <View style={styles.statsRow}>
              <View style={[styles.statCard, styles.statCardSuccess]}>
                <Text style={styles.statNumber}>{counts.onTime}</Text>
                <Text style={styles.statLabel}>Tepat Waktu</Text>
              </View>

              <View style={[styles.statCard, styles.statCardWarning]}>
                <Text style={styles.statNumberWarning}>{counts.late}</Text>
                <Text style={styles.statLabel}>Terlambat</Text>
              </View>

              <View style={[styles.statCard, styles.statCardSecondary]}>
                <Text style={styles.statNumberSecondary}>
                  {formatDisplayClass(student.className) || '-'}
                </Text>
                <Text style={styles.statLabel}>Kelas</Text>
              </View>
            </View>

            {/* Quick Status Filter Pills */}
            <View style={styles.filterPillsRow}>
              {[
                { key: 'all' as const, label: `Semua (${counts.total})` },
                { key: 'on_time' as const, label: `Tepat Waktu (${counts.onTime})` },
                { key: 'late' as const, label: `Terlambat (${counts.late})` },
                { key: 'excused' as const, label: `Izin (${counts.excused})` },
              ].map((chip) => {
                const active = statusFilter === chip.key;
                return (
                  <Pressable
                    key={chip.key}
                    accessibilityRole="button"
                    onPress={() => setStatusFilter(chip.key)}
                    style={[
                      styles.filterChip,
                      active ? styles.filterChipActive : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        active ? styles.filterChipTextActive : null,
                      ]}
                    >
                      {chip.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Search Bar */}
            <View style={styles.searchWrap}>
              <Ionicons
                name="search-outline"
                size={17}
                color={colors.textMuted}
              />
              <TextInput
                style={styles.searchInput}
                placeholder="Cari mata kuliah atau modul..."
                placeholderTextColor={colors.textMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery ? (
                <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                  <Ionicons
                    name="close-circle"
                    size={16}
                    color={colors.textMuted}
                  />
                </Pressable>
              ) : null}
            </View>

            {/* List Title */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Semua Kehadiran</Text>
              <Text style={styles.sectionSubtitle}>
                {filteredHistory.length} Catatan
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          searchQuery || statusFilter !== 'all' ? (
            <StudentEmptyState
              icon="search-outline"
              title="Tidak Ada Riwayat yang Cocok"
              message={
                searchQuery
                  ? `Tidak ditemukan presensi dengan kata kunci "${searchQuery}".`
                  : 'Tidak ada riwayat presensi pada kategori filter ini.'
              }
            />
          ) : (
            <StudentEmptyState
              icon="document-text-outline"
              title="Belum Ada Riwayat Presensi"
              message="Catatan kehadiran Anda akan otomatis tersimpan di sini setelah berhasil melakukan presensi sesi praktikum."
            />
          )
        }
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
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    ...theme.shadows.card,
  },
  statCardSuccess: {
    backgroundColor: colors.successSoft,
    borderColor: '#A7F3D0',
  },
  statCardWarning: {
    backgroundColor: colors.warningSoft,
    borderColor: '#FDE68A',
  },
  statCardSecondary: {
    backgroundColor: colors.tealSoft,
    borderColor: '#99F6E4',
  },
  statNumber: {
    fontSize: 21,
    fontWeight: '800',
    color: colors.successDark,
  },
  statNumberWarning: {
    fontSize: 21,
    fontWeight: '800',
    color: colors.warningDark,
  },
  statNumberSecondary: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.tealDark,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    marginTop: 2,
  },
  filterPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: spacing.sm,
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  filterChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    marginBottom: spacing.md,
  },
  searchInput: {
    flex: 1,
    marginLeft: spacing.sm,
    fontSize: 13,
    color: colors.textPrimary,
    paddingVertical: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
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
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  loadingText: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: spacing.md,
    textAlign: 'center',
  },
});

export default HistoryScreen;
