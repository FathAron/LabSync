import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { AppButton, AppCard, SkeletonBlock } from '../../src/components/ui';
import WeeklyCalendarStrip from '../../src/components/WeeklyCalendarStrip';
import SessionCard from '../../src/features/student/components/SessionCard';
import StudentEmptyState from '../../src/features/student/components/StudentEmptyState';
import StatusBadge from '../../src/components/StatusBadge';

import {
  CONTENT_MAX_WIDTH,
  colors,
  radius,
  spacing,
} from '../../src/styles/theme';
import { SESSION_STATUS } from '../../src/features/student/studentUtils';
import { useStudentModule } from '../../src/features/student/useStudentModule';
import { useApp } from '../../src/context/AppContext';
import { useFines } from '../../src/hooks/useFines';
import { getJakartaTodayString } from '../../src/utils/dateUtils';
import { formatDisplayClass } from '../../src/utils/classUtils';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

/**
 * Layar utama (beranda) modul praktikan yang menampilkan aksi presensi, ringkasan, dan jadwal praktikum.
 * - Tugas: Menampilkan kartu aksi QR/kode manual, ringkasan hadir/kelas/denda, kalender mingguan, dan daftar sesi.
 * - Mengurus: State filter tanggal, ekspansi bagian sesi, penanganan deep-link sessionId, serta pengelompokan sesi.
 * - Berkaitan dengan: useStudentModule, useApp, useFines, WeeklyCalendarStrip, SessionCard, dan rute /student/*.
 */
export default function StudentDashboardScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ sessionId?: string | string[] }>();
  const { currentStudent, showToast } = useApp();
  const {
    student,
    allSessions,
    mySessions,
    myRecords,
    dataLoading,
    findRecord,
    isAttended,
  } = useStudentModule();
  const { invoices } = useFines(currentStudent);

  const [selectedDate, setSelectedDate] = useState<string>(getJakartaTodayString);
  const [dateFilterActive, setDateFilterActive] = useState(false);
  const [activeExpanded, setActiveExpanded] = useState(true);
  const [upcomingExpanded, setUpcomingExpanded] = useState(true);
  const [closedExpanded, setClosedExpanded] = useState(false);

  const handledNotifSessionRef = useRef<string | null>(null);

  const incomingSessionId = Array.isArray(params.sessionId)
    ? params.sessionId[0]
    : params.sessionId;

  // Deep link dari push notifikasi hanya langsung ke QR Scanner bila gerbang presensi sudah dibuka
  useEffect(() => {
    if (!incomingSessionId || dataLoading) return;
    if (handledNotifSessionRef.current === incomingSessionId) return;
    handledNotifSessionRef.current = incomingSessionId;

    const matchedSession = mySessions.find((s) => String(s.id) === incomingSessionId);
    if (matchedSession && matchedSession.status === SESSION_STATUS.ACTIVE && matchedSession.attendanceOpen !== true) {
      showToast('Sesi praktikum dimulai! Tunggu Asprak membuka QR / Kode Presensi.', 'info');
      return;
    }

    router.push({
      pathname: '/student/scanner',
      params: { sessionId: incomingSessionId },
    });
  }, [dataLoading, incomingSessionId, mySessions, router, showToast]);

  const sessionDates = useMemo(
    () =>
      Array.from(
        new Set(
          mySessions
            .map((s) => (typeof s.date === 'string' ? s.date : ''))
            .filter(Boolean)
        )
      ),
    [mySessions]
  );

  /**
   * Memilih atau membatalkan pilihan tanggal pada kalender mingguan untuk memfilter sesi.
   * - Tugas: Mengaktifkan filter tanggal tertentu atau menonaktifkannya jika tanggal yang sama diketuk ulang.
   * - Mengurus: State selectedDate dan dateFilterActive.
   * - Berkaitan dengan: WeeklyCalendarStrip dan daftar displayedSessions.
   */
  const handleSelectDate = useCallback(
    (dateIso: string) => {
      if (dateFilterActive && selectedDate === dateIso) {
        setDateFilterActive(false);
      } else {
        setSelectedDate(dateIso);
        setDateFilterActive(true);
      }
    },
    [dateFilterActive, selectedDate]
  );

  /**
   * Mengatur ulang filter tanggal kembali ke hari ini (WIB) dan menampilkan semua jadwal.
   * - Tugas: Mereset selectedDate ke tanggal Jakarta saat ini dan mematikan dateFilterActive.
   * - Mengurus: State selectedDate dan dateFilterActive.
   * - Berkaitan dengan: getJakartaTodayString dan WeeklyCalendarStrip.
   */
  const handleResetDate = () => {
    setSelectedDate(getJakartaTodayString());
    setDateFilterActive(false);
  };

  /**
   * Mengubah status buka/tutup bagian daftar sesi dengan animasi transisi layout.
   * - Tugas: Memicu LayoutAnimation lalu membalikkan nilai boolean state ekspansi bagian sesi.
   * - Mengurus: State UI activeExpanded, upcomingExpanded, atau closedExpanded.
   * - Berkaitan dengan: LayoutAnimation dan daftar sesi aktif, mendatang, serta selesai.
   */
  const toggleSection = (setter: React.Dispatch<React.SetStateAction<boolean>>) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setter((prev) => !prev);
  };

  const liveSessions = useMemo(
    () => mySessions.filter((s) => s.status === SESSION_STATUS.ACTIVE),
    [mySessions]
  );

  const openAttendanceSessions = useMemo(
    () => liveSessions.filter((s) => s.attendanceOpen === true),
    [liveSessions]
  );

  const primaryOpenAttendanceSession = useMemo(
    () =>
      openAttendanceSessions.find((s) => !isAttended(s.id)) ??
      openAttendanceSessions[0] ??
      null,
    [isAttended, openAttendanceSessions]
  );

  const primaryActiveSession = useMemo(
    () =>
      primaryOpenAttendanceSession ??
      liveSessions.find((s) => !isAttended(s.id)) ??
      liveSessions[0] ??
      null,
    [isAttended, liveSessions, primaryOpenAttendanceSession]
  );

  const canUseHeroAttendance = Boolean(primaryOpenAttendanceSession);

  const nextUpcomingSession = useMemo(
    () => mySessions.find((s) => s.status === SESSION_STATUS.PENDING) ?? null,
    [mySessions]
  );

  const displayedSessions = useMemo(() => {
    if (!dateFilterActive) return mySessions;
    return mySessions.filter((s) => s.date === selectedDate);
  }, [mySessions, selectedDate, dateFilterActive]);

  const activeSessions = useMemo(
    () => displayedSessions.filter((s) => s.status === SESSION_STATUS.ACTIVE),
    [displayedSessions]
  );

  const upcomingSessions = useMemo(
    () => displayedSessions.filter((s) => s.status === SESSION_STATUS.PENDING),
    [displayedSessions]
  );

  const closedSessions = useMemo(
    () => displayedSessions.filter((s) => s.status === SESSION_STATUS.CLOSED),
    [displayedSessions]
  );

  const unpaidFinesCount = useMemo(
    () =>
      invoices.filter(
        (inv) =>
          inv.status === 'UNPAID' ||
          inv.status === 'PENDING' ||
          inv.status === 'FAILED'
      ).length,
    [invoices]
  );

  if (dataLoading) {
    return (
      <View style={styles.container}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <SkeletonBlock height={156} borderRadius={radius.lg} />
          <View style={styles.skeletonSpacer} />
          <SkeletonBlock height={76} borderRadius={radius.md} />
          <View style={styles.skeletonSpacer} />
          <SkeletonBlock height={180} borderRadius={radius.lg} />
        </ScrollView>
      </View>
    );
  }

  if (!student) {
    return (
      <StudentEmptyState
        icon="person-outline"
        title="Identitas Praktikan Belum Tersedia"
        message="Silakan masuk kembali dengan akun praktikan agar jadwal dapat ditampilkan."
      />
    );
  }

  /**
   * Membuka layar pemindai QR Code presensi dengan parameter opsional ID sesi.
   * - Tugas: Menavigasi praktikan ke halaman /student/scanner.
   * - Mengurus: Navigasi router Expo dengan query param sessionId.
   * - Berkaitan dengan: expo-router dan layar StudentQrScannerScreen (/student/scanner).
   */
  const openQrScanner = (sessionId?: string) => {
    router.push({
      pathname: '/student/scanner',
      params: sessionId ? { sessionId } : undefined,
    });
  };

  /**
   * Membuka layar input kode presensi manual 6 digit dengan parameter opsional ID sesi.
   * - Tugas: Menavigasi praktikan ke halaman /student/attendance.
   * - Mengurus: Navigasi router Expo dengan query param sessionId.
   * - Berkaitan dengan: expo-router dan layar StudentManualAttendanceScreen (/student/attendance).
   */
  const openManualEntry = (sessionId?: string) => {
    router.push({
      pathname: '/student/attendance',
      params: sessionId ? { sessionId } : undefined,
    });
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* HERO ATTENDANCE ACTION CARD */}
        <AppCard padding="lg" highlighted={canUseHeroAttendance} style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroHeaderInfo}>
              <Text style={styles.heroOverline}>PRESENSI PRAKTIKUM</Text>
              <Text style={styles.heroTitle}>
                {primaryOpenAttendanceSession
                  ? primaryOpenAttendanceSession.courseName
                  : primaryActiveSession
                  ? primaryActiveSession.courseName
                  : nextUpcomingSession
                  ? `Berikutnya: ${nextUpcomingSession.courseName}`
                  : 'Belum Ada Sesi Dibuka'}
              </Text>
              <Text style={styles.heroMeta} numberOfLines={2}>
                {primaryOpenAttendanceSession
                  ? `${primaryOpenAttendanceSession.moduleCode} · ${primaryOpenAttendanceSession.room} · Asprak ${primaryOpenAttendanceSession.assistantName || '-'}`
                  : primaryActiveSession
                  ? `Sesi berlangsung · Menunggu Asprak ${primaryActiveSession.assistantName || '-'} membuka QR / Kode Presensi.`
                  : nextUpcomingSession
                  ? `${nextUpcomingSession.moduleCode} · ${nextUpcomingSession.startTime} WIB · ${nextUpcomingSession.room}`
                  : 'Pindai QR Code atau masukkan kode 6 digit setelah Asprak membuka presensi.'}
              </Text>
            </View>

            {primaryActiveSession ? (
              <StatusBadge status="ACTIVE" size="sm" />
            ) : nextUpcomingSession ? (
              <StatusBadge status="PENDING" size="sm" />
            ) : null}
          </View>

          <View style={styles.heroActions}>
            <AppButton
              label={
                canUseHeroAttendance
                  ? 'SCAN QR PRESENSI'
                  : primaryActiveSession
                  ? 'MENUNGGU ASPRAK BUKA QR'
                  : 'SCAN QR BELUM DIBUKA'
              }
              variant={canUseHeroAttendance ? 'accent' : 'secondary'}
              size="lg"
              icon={canUseHeroAttendance ? 'qr-code-outline' : 'lock-closed-outline'}
              disabled={!canUseHeroAttendance}
              onPress={() =>
                openQrScanner(
                  openAttendanceSessions.length === 1 && primaryOpenAttendanceSession
                    ? String(primaryOpenAttendanceSession.id)
                    : undefined
                )
              }
              fullWidth
            />
            <AppButton
              label="Masukkan Kode Presensi 6 Digit"
              variant="secondary"
              size="md"
              icon="keypad-outline"
              disabled={!canUseHeroAttendance}
              onPress={() =>
                openManualEntry(
                  openAttendanceSessions.length === 1 && primaryOpenAttendanceSession
                    ? String(primaryOpenAttendanceSession.id)
                    : undefined
                )
              }
              fullWidth
            />
          </View>
        </AppCard>

        {/* COMPACT SUMMARY STRIP */}
        <View style={styles.statsStrip}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/student/history')}
            style={({ pressed }) => [
              styles.statPill,
              styles.statPillSuccess,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.statValue, { color: colors.successDark }]}>
              {myRecords.length}
            </Text>
            <Text style={styles.statLabel}>Total Hadir</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/student/maps')}
            style={({ pressed }) => [
              styles.statPill,
              styles.statPillTeal,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.statValue, { color: colors.tealDark }]}>
              {formatDisplayClass(student.className) || '-'}
            </Text>
            <Text style={styles.statLabel}>Kelas • Peta</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/student/payments')}
            style={({ pressed }) => [
              styles.statPill,
              unpaidFinesCount > 0 && styles.statPillAlert,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.statValue,
                unpaidFinesCount > 0 && styles.statValueAlert,
              ]}
            >
              {unpaidFinesCount}
            </Text>
            <Text
              style={[
                styles.statLabel,
                unpaidFinesCount > 0 && styles.statLabelAlert,
              ]}
            >
              Tagihan Denda
            </Text>
          </Pressable>
        </View>

        {/* WEEKLY CALENDAR STRIP */}
        <WeeklyCalendarStrip
          selectedDate={selectedDate}
          onSelectDate={handleSelectDate}
          sessionDates={sessionDates}
          onReset={dateFilterActive ? handleResetDate : undefined}
        />

        {dateFilterActive ? (
          <View style={styles.filterBar}>
            <Text style={styles.filterText}>
              Menampilkan jadwal <Text style={styles.filterDate}>{selectedDate}</Text>
            </Text>
            <Pressable onPress={handleResetDate} style={styles.clearFilterBtn}>
              <Text style={styles.clearFilterText}>Semua Jadwal</Text>
            </Pressable>
          </View>
        ) : null}

        {/* SESSION SECTIONS */}
        {mySessions.length === 0 ? (
          <StudentEmptyState
            icon="calendar-outline"
            title="Jadwal Praktikum Belum Tersedia"
            message={
              allSessions.length > 0
                ? 'Belum ada jadwal praktikum yang terdaftar untuk kelas Anda.'
                : 'Belum ada sesi praktikum yang dijadwalkan oleh asisten.'
            }
          />
        ) : displayedSessions.length === 0 ? (
          <StudentEmptyState
            icon="calendar-outline"
            title="Tidak Ada Sesi Pada Tanggal Ini"
            message="Pilih tanggal lain di kalender atau ketuk Semua Jadwal."
          />
        ) : (
          <>
            {activeSessions.length > 0 ? (
              <View style={styles.sectionWrap}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => toggleSection(setActiveExpanded)}
                  style={styles.sectionHeader}
                >
                  <View style={styles.sectionHeaderLeft}>
                    <View style={[styles.dot, { backgroundColor: colors.success }]} />
                    <Text style={styles.sectionTitle}>Sedang Berlangsung</Text>
                    <View style={styles.countBadge}>
                      <Text style={styles.countText}>{activeSessions.length}</Text>
                    </View>
                  </View>
                  <Ionicons
                    name={activeExpanded ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={colors.textSecondary}
                  />
                </Pressable>

                {activeExpanded ? (
                  <View style={styles.sectionCards}>
                    {activeSessions.map((session) => (
                      <SessionCard
                        key={String(session.id)}
                        session={session}
                        attended={isAttended(session.id)}
                        attendance={findRecord(session.id)}
                        onPressAttend={(s) => openQrScanner(String(s.id))}
                        onPressManualCode={(s) => openManualEntry(String(s.id))}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}

            {upcomingSessions.length > 0 ? (
              <View style={styles.sectionWrap}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => toggleSection(setUpcomingExpanded)}
                  style={styles.sectionHeader}
                >
                  <View style={styles.sectionHeaderLeft}>
                    <View style={[styles.dot, { backgroundColor: colors.warning }]} />
                    <Text style={styles.sectionTitle}>Sesi Mendatang</Text>
                    <View style={styles.countBadge}>
                      <Text style={styles.countText}>{upcomingSessions.length}</Text>
                    </View>
                  </View>
                  <Ionicons
                    name={upcomingExpanded ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={colors.textSecondary}
                  />
                </Pressable>

                {upcomingExpanded ? (
                  <View style={styles.sectionCards}>
                    {upcomingSessions.map((session) => (
                      <SessionCard
                        key={String(session.id)}
                        session={session}
                        attended={isAttended(session.id)}
                        attendance={findRecord(session.id)}
                        onPressAttend={(s) => openQrScanner(String(s.id))}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}

            {closedSessions.length > 0 ? (
              <View style={styles.sectionWrap}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => toggleSection(setClosedExpanded)}
                  style={styles.sectionHeader}
                >
                  <View style={styles.sectionHeaderLeft}>
                    <View style={[styles.dot, { backgroundColor: colors.neutral }]} />
                    <Text style={styles.sectionTitle}>Sesi Selesai</Text>
                    <View style={styles.countBadge}>
                      <Text style={styles.countText}>{closedSessions.length}</Text>
                    </View>
                  </View>
                  <Ionicons
                    name={closedExpanded ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={colors.textSecondary}
                  />
                </Pressable>

                {closedExpanded ? (
                  <View style={styles.sectionCards}>
                    {closedSessions.map((session) => (
                      <SessionCard
                        key={String(session.id)}
                        session={session}
                        attended={isAttended(session.id)}
                        attendance={findRecord(session.id)}
                        onPressAttend={(s) => openQrScanner(String(s.id))}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    backgroundColor: colors.background,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl * 2,
    gap: spacing.md,
  },
  skeletonSpacer: {
    height: spacing.md,
  },
  heroCard: {
    gap: spacing.md,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heroHeaderInfo: {
    flex: 1,
    gap: 3,
  },
  heroOverline: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: colors.accent,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    lineHeight: 24,
  },
  heroMeta: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
  },
  heroActions: {
    gap: spacing.sm,
  },
  statsStrip: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  statPill: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
  },
  statPillSuccess: {
    backgroundColor: colors.successSoft,
    borderColor: '#A7F3D0',
  },
  statPillTeal: {
    backgroundColor: colors.tealSoft,
    borderColor: '#99F6E4',
  },
  statPillAlert: {
    backgroundColor: colors.dangerSoft,
    borderColor: '#FECACA',
  },
  statValue: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  statValueAlert: {
    color: colors.danger,
  },
  statLabel: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  statLabelAlert: {
    color: colors.dangerDark,
    fontWeight: '600',
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  filterDate: {
    fontWeight: '700',
    color: colors.text,
  },
  clearFilterBtn: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  clearFilterText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
  },
  sectionWrap: {
    marginTop: spacing.xs,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  countBadge: {
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  countText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  sectionCards: {
    gap: spacing.xs,
  },
  pressed: {
    opacity: 0.78,
  },
});
