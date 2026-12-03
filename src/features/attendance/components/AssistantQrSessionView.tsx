import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { copyTextSafely, triggerHapticSelection } from '../../../utils/safeExpoModules';
import { AppButton, AppCard, SkeletonBlock } from '../../../components/ui';
import StatusBadge from '../../../components/StatusBadge';
import AttendanceSummaryModal from '../../assistant/components/AttendanceSummaryModal';
import { QrCodeSvg } from './QrCodeSvg';
import {
  closeSessionAttendanceChallenge,
  closeSessionAttendanceWindow,
  fetchSessionAttendanceStatus,
  requestSessionAttendanceChallenge,
} from '../../../services/attendanceQrService';
import { useApp } from '../../../context/AppContext';
import { useLaboratories } from '../../../hooks/useLaboratories';
import { usePracticum } from '../../../hooks/usePracticum';
import { useLeave } from '../../../hooks/useLeave';
import type {
  AttendanceChallengePayload,
  AttendanceChallengeSessionSummary,
  AttendanceRecord,
  LeaveRequest,
  Session,
} from '../../../types/models';
import { CONTENT_MAX_WIDTH, colors, radius, spacing } from '../../../styles/theme';
import { formatSessionDate, getJakartaTodayString } from '../../../utils/dateUtils';
import { formatDisplayClass, isClassMatching } from '../../../utils/classUtils';

interface AssistantQrSessionViewProps {
  sessionId: string;
  onBack: () => void;
}

/**
 * Memformat sisa detik menjadi teks hitung mundur yang mudah dibaca.
 * - Tugas: Mengonversi jumlah detik menjadi format `X dtk` atau `Xm YYd`.
 * - Mengurus: Kalkulasi menit/detik dan padding angka untuk tampilan timer kode manual.
 * - Berkaitan dengan: Komponen `AssistantQrSessionView` pada kartu kode presensi manual.
 */
const formatCountdown = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (mins <= 0) return `${rem} dtk`;
  return `${mins}m ${String(rem).padStart(2, '0')}d`;
};

/**
 * Tampilan sesi presensi QR & kode manual untuk asisten praktikum.
 * - Tugas: Menampilkan QR Code dinamis, kode 6 digit, kontrol buka/kunci/tutup sesi, dan monitoring kehadiran real-time.
 * - Mengurus: State challenge QR/manual, sinkronisasi offset waktu server, daftar hadir/izin/belum hadir, dan aksi sesi.
 * - Berkaitan dengan: `attendanceQrService`, `usePracticum`, `useLaboratories`, `useLeave`, `QrCodeSvg`, dan `AttendanceSummaryModal`.
 */
export const AssistantQrSessionView: React.FC<AssistantQrSessionViewProps> = ({
  sessionId,
  onBack,
}) => {
  const { width } = useWindowDimensions();
  const { showToast } = useApp();
  const { laboratories } = useLaboratories();
  const { sessions, students, getAttendanceForSession, closeSession } = usePracticum();
  const { leaveRequests } = useLeave();

  const liveSession: Session | null = useMemo(
    () => sessions.find((s) => s.id === sessionId) ?? null,
    [sessionId, sessions]
  );

  const liveAttendees: AttendanceRecord[] = useMemo(
    () => getAttendanceForSession(sessionId),
    [getAttendanceForSession, sessionId]
  );

  const approvedLeaves: LeaveRequest[] = useMemo(
    () =>
      leaveRequests.filter(
        (req) => req.sessionId === sessionId && req.status === 'APPROVED'
      ),
    [leaveRequests, sessionId]
  );

  const [challenge, setChallenge] = useState<AttendanceChallengePayload | null>(null);
  const [statusSession, setStatusSession] =
    useState<AttendanceChallengeSessionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [openingAttendance, setOpeningAttendance] = useState(false);
  const [lockingAttendance, setLockingAttendance] = useState(false);
  const [refreshingQr, setRefreshingQr] = useState(false);
  const [regeneratingCode, setRegeneratingCode] = useState(false);
  const [closingSession, setClosingSession] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedRecently, setCopiedRecently] = useState(false);
  const [recapVisible, setRecapVisible] = useState(false);

  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const autoRefreshingRef = useRef(false);
  const autoRefreshCooldownUntilRef = useRef(0);

  const qrSize = useMemo(() => {
    if (width >= 900) return 280;
    if (width >= 600) return 256;
    return Math.min(236, Math.max(192, width - 110));
  }, [width]);

  /**
   * Meminta atau merotasi challenge QR dan kode manual presensi dari server.
   * - Tugas: Mengambil payload QR dan kode 6 digit terbaru beserta opsi mulai sesi atau rotasi paksa.
   * - Mengurus: State `loading`, `refreshingQr`, `regeneratingCode`, `errorMsg`, `serverOffsetMs`, dan `challenge`.
   * - Berkaitan dengan: `requestSessionAttendanceChallenge` dan efek auto-rotasi pada `AssistantQrSessionView`.
   */
  const fetchChallenge = useCallback(
    async (opts: {
      startSession?: boolean;
      forceRefreshQr?: boolean;
      regenerateManualCode?: boolean;
      silent?: boolean;
    } = {}) => {
      if (!opts.silent) {
        if (opts.forceRefreshQr) setRefreshingQr(true);
        else if (opts.regenerateManualCode) setRegeneratingCode(true);
        else setLoading(true);
      }
      setErrorMsg(null);

      try {
        const res = await requestSessionAttendanceChallenge({
          sessionId,
          startSession: opts.startSession,
          forceRefreshQr: opts.forceRefreshQr,
          regenerateManualCode: opts.regenerateManualCode,
        });

        if (!res.ok || !res.data) {
          setErrorMsg(res.message || 'Gagal memuat QR presensi.');
          autoRefreshCooldownUntilRef.current = Date.now() + 10_000;
          return;
        }

        autoRefreshCooldownUntilRef.current = 0;
        const serverMs = Date.parse(res.data.serverNow);
        if (!Number.isNaN(serverMs)) {
          setServerOffsetMs(serverMs - Date.now());
        }
        setChallenge(res.data);
      } finally {
        setLoading(false);
        setRefreshingQr(false);
        setRegeneratingCode(false);
        autoRefreshingRef.current = false;
      }
    },
    [sessionId]
  );

  /**
   * Memuat ulang status presensi sesi saat ini dari server tanpa langsung membuka presensi.
   * - Tugas: Mengecek apakah jendela presensi sesi sedang terbuka dan menyinkronkan data sesi serta challenge aktif.
   * - Mengurus: State `loading`, `errorMsg`, `serverOffsetMs`, `statusSession`, dan `challenge`.
   * - Berkaitan dengan: `fetchSessionAttendanceStatus` dan tombol muat ulang status pada kartu error.
   */
  const loadChallengeStatus = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchSessionAttendanceStatus(sessionId);
      if (!res.ok || !res.data) {
        setErrorMsg(res.message || 'Gagal memeriksa status presensi sesi.');
        return;
      }

      const serverMs = Date.parse(res.data.serverNow);
      if (!Number.isNaN(serverMs)) {
        setServerOffsetMs(serverMs - Date.now());
      }
      setStatusSession(res.data.session);

      if (res.data.attendanceOpen && res.data.qrPayload && res.data.manualCode) {
        setChallenge(res.data as AttendanceChallengePayload);
      } else {
        setChallenge(null);
      }
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  // Initial load: hanya cek status sesi & QR aktif tanpa otomatis membuka presensi mahasiswa
  useEffect(() => {
    let active = true;

    /**
     * Memeriksa status presensi awal saat komponen dimuat.
     * - Tugas: Mengambil status sesi dan challenge aktif secara aman dengan penjagaan flag `active`.
     * - Mengurus: State awal `statusSession`, `challenge`, `serverOffsetMs`, `errorMsg`, dan `loading`.
     * - Berkaitan dengan: `fetchSessionAttendanceStatus` dan lifecycle mount `AssistantQrSessionView`.
     */
    const initChallengeStatus = async () => {
      try {
        const res = await fetchSessionAttendanceStatus(sessionId);
        if (!active) return;

        if (!res.ok || !res.data) {
          setErrorMsg(res.message || 'Gagal memeriksa status presensi sesi.');
          return;
        }

        const serverMs = Date.parse(res.data.serverNow);
        if (!Number.isNaN(serverMs)) {
          setServerOffsetMs(serverMs - Date.now());
        }
        setStatusSession(res.data.session);

        if (res.data.attendanceOpen && res.data.qrPayload && res.data.manualCode) {
          setChallenge(res.data as AttendanceChallengePayload);
        } else {
          setChallenge(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void initChallengeStatus();
    return () => {
      active = false;
    };
  }, [sessionId]);

  /**
   * Membuka jendela presensi mahasiswa serta menerbitkan QR Code dan kode 6 digit.
   * - Tugas: Mengaktifkan sesi (jika belum ACTIVE) dan meminta challenge presensi baru dari server.
   * - Mengurus: State `openingAttendance`, `errorMsg`, `statusSession`, `challenge`, dan notifikasi toast.
   * - Berkaitan dengan: `requestSessionAttendanceChallenge` dan `showToast` dari `AppContext`.
   */
  const handleOpenAttendance = useCallback(async () => {
    if (openingAttendance) return;
    setOpeningAttendance(true);
    setErrorMsg(null);
    try {
      const res = await requestSessionAttendanceChallenge({
        sessionId,
        startSession: (liveSession?.status ?? statusSession?.status) !== 'ACTIVE',
      });
      if (!res.ok || !res.data) {
        setErrorMsg(res.message || 'Gagal membuka presensi & menerbitkan QR.');
        showToast(res.message || 'Gagal membuka presensi.', 'error');
        return;
      }
      const serverMs = Date.parse(res.data.serverNow);
      if (!Number.isNaN(serverMs)) {
        setServerOffsetMs(serverMs - Date.now());
      }
      setStatusSession(res.data.session);
      setChallenge(res.data);
      showToast('Presensi dibuka! QR Code dan kode 6 digit aktif.', 'success');
    } finally {
      setOpeningAttendance(false);
    }
  }, [liveSession?.status, openingAttendance, sessionId, showToast, statusSession?.status]);

  /**
   * Mengunci sementara jendela presensi mahasiswa tanpa menutup sesi praktikum.
   * - Tugas: Menonaktifkan QR dan kode manual aktif agar mahasiswa tidak dapat melakukan presensi.
   * - Mengurus: State `lockingAttendance`, `challenge`, `statusSession`, dan notifikasi toast.
   * - Berkaitan dengan: `closeSessionAttendanceWindow` dan `showToast` dari `AppContext`.
   */
  const handleLockAttendance = useCallback(async () => {
    if (lockingAttendance) return;
    setLockingAttendance(true);
    try {
      const res = await closeSessionAttendanceWindow(sessionId);
      if (!res.ok) {
        showToast(res.message || 'Gagal mengunci presensi sesi.', 'error');
        return;
      }
      setChallenge(null);
      setStatusSession((prev) => (prev ? { ...prev, attendanceOpen: false } : prev));
      showToast(
        'Presensi dikunci. Mahasiswa tidak dapat absen hingga presensi dibuka kembali.',
        'success'
      );
    } finally {
      setLockingAttendance(false);
    }
  }, [lockingAttendance, sessionId, showToast]);

  // 1-second timer for live QR & manual code countdown + auto-rotation
  useEffect(() => {
    const interval = setInterval(() => {
      setNowTickMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const adjustedNowMs = nowTickMs + serverOffsetMs;
  const qrRemainingSec = challenge
    ? Math.max(0, Math.ceil((Date.parse(challenge.qrExpiresAt) - adjustedNowMs) / 1000))
    : 0;
  const manualRemainingSec = challenge
    ? Math.max(
        0,
        Math.ceil((Date.parse(challenge.manualExpiresAt) - adjustedNowMs) / 1000)
      )
    : 0;

  useEffect(() => {
    if (!challenge || loading) return;
    const effectiveStatus = liveSession?.status || challenge.session.status;
    if (effectiveStatus !== 'ACTIVE') return;
    if (liveSession && liveSession.attendanceOpen === false) return;

    if (
      (qrRemainingSec <= 1 || manualRemainingSec <= 1) &&
      !autoRefreshingRef.current &&
      Date.now() >= autoRefreshCooldownUntilRef.current
    ) {
      autoRefreshingRef.current = true;
      void fetchChallenge({
        silent: true,
        forceRefreshQr: qrRemainingSec <= 1,
        regenerateManualCode: manualRemainingSec <= 1,
      });
    }
  }, [
    challenge,
    fetchChallenge,
    liveSession,
    loading,
    manualRemainingSec,
    qrRemainingSec,
  ]);

  /**
   * Menyalin kode presensi manual 6 digit ke clipboard perangkat.
   * - Tugas: Menyalin `challenge.manualCode` dan memberikan umpan balik haptik serta toast.
   * - Mengurus: State `copiedRecently`, clipboard sistem, dan notifikasi status penyalinan.
   * - Berkaitan dengan: `copyTextSafely`, `triggerHapticSelection`, dan `showToast`.
   */
  const handleCopyCode = async () => {
    if (!challenge?.manualCode) return;
    const outcome = await copyTextSafely(challenge.manualCode);
    triggerHapticSelection();
    if (outcome === 'clipboard') {
      setCopiedRecently(true);
      showToast(`Kode ${challenge.manualCode} disalin ke clipboard.`, 'success');
      setTimeout(() => setCopiedRecently(false), 2200);
    } else if (outcome === 'failed') {
      showToast(`Kode presensi: ${challenge.manualCode}`, 'info');
    }
  };

  /**
   * Menampilkan dialog konfirmasi lalu menutup sesi praktikum secara permanen.
   * - Tugas: Meminta konfirmasi asisten (web/native) sebelum menonaktifkan seluruh token presensi dan menutup sesi.
   * - Mengurus: State `closingSession`, panggilan API penutupan sesi beserta fallback lokal, dan navigasi kembali.
   * - Berkaitan dengan: `closeSessionAttendanceChallenge`, `closeSession` dari `usePracticum`, dan callback `onBack`.
   */
  const handleCloseSession = () => {
    const courseName = liveSession?.courseName || challenge?.session.courseName || 'sesi ini';
    const title = 'Tutup Sesi Praktikum?';
    const message = `Menutup ${courseName} akan langsung menonaktifkan QR Code dan kode presensi 6 digit.`;
    /**
     * Menjalankan proses penutupan sesi ke backend dengan fallback penutupan lokal.
     * - Tugas: Memanggil API penutupan challenge sesi dan fallback `closeSession` bila API gagal.
     * - Mengurus: State `closingSession`, toast hasil, dan pemanggilan `onBack` saat berhasil.
     * - Berkaitan dengan: `closeSessionAttendanceChallenge` dan `closeSession`.
     */
    const executeClose = async () => {
      setClosingSession(true);
      try {
        const apiRes = await closeSessionAttendanceChallenge(sessionId);
        if (!apiRes.ok) {
          // Fallback tutup sesi langsung agar tidak buntu jika backend terputus sementara
          const fallbackRes = await closeSession(sessionId);
          if (!fallbackRes.ok) {
            showToast(fallbackRes.message, 'error');
            return;
          }
        }
        showToast('Sesi praktikum dan token QR telah ditutup.', 'success');
        onBack();
      } finally {
        setClosingSession(false);
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm(`${title}\n\n${message}`)) {
        void executeClose();
      }
      return;
    }

    Alert.alert(title, message, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Ya, Tutup Sesi',
        style: 'destructive',
        onPress: () => {
          void executeClose();
        },
      },
    ]);
  };

  const enrolledStudents = useMemo(() => {
    const labId = liveSession?.laboratoryId || challenge?.session.laboratoryId || '';
    const linkedLab = labId ? laboratories.find((l) => l.id === labId) : undefined;
    if (linkedLab?.studentIds && linkedLab.studentIds.length > 0) {
      const idSet = new Set(linkedLab.studentIds);
      return students
        .filter((stu) => idSet.has(stu.uid))
        .sort((a, b) => a.name.localeCompare(b.name, 'id'));
    }

    const classTarget =
      liveSession?.targetClassCode ||
      liveSession?.mainClass ||
      liveSession?.className ||
      challenge?.session.className ||
      '';
    if (!classTarget) return [];
    return students
      .filter((stu) =>
        isClassMatching(stu.classCode || stu.className, classTarget)
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [
    challenge?.session.className,
    challenge?.session.laboratoryId,
    laboratories,
    liveSession?.className,
    liveSession?.laboratoryId,
    liveSession?.mainClass,
    liveSession?.targetClassCode,
    students,
  ]);

  const absentStudents = useMemo(() => {
    const coveredUids = new Set<string>();
    liveAttendees.forEach((rec) => coveredUids.add(rec.studentId));
    approvedLeaves.forEach((req) => coveredUids.add(req.studentId));
    return enrolledStudents.filter((stu) => !coveredUids.has(stu.uid));
  }, [approvedLeaves, enrolledStudents, liveAttendees]);

  // Hitung monitoring real-time langsung dari snapshot Firestore + metadata sesi
  const metrics = useMemo(() => {
    const capacity = Math.max(
      0,
      liveSession?.totalStudents ?? challenge?.session.totalStudents ?? 0,
      enrolledStudents.length
    );
    const attendedUids = new Set<string>();
    let onTime = 0;
    let late = 0;
    let excusedRecords = 0;

    liveAttendees.forEach((rec) => {
      attendedUids.add(rec.studentId);
      const st = rec.attendanceStatus || 'ON_TIME';
      if (rec.status === 'EXCUSED' || st === 'EXCUSED') {
        excusedRecords += 1;
      } else if (st === 'LATE') {
        late += 1;
      } else {
        onTime += 1;
      }
    });

    let approvedExtra = 0;
    approvedLeaves.forEach((req) => {
      if (!attendedUids.has(req.studentId)) {
        approvedExtra += 1;
      }
    });

    const present = onTime + late;
    const excused = excusedRecords + approvedExtra;
    const absent =
      enrolledStudents.length > 0
        ? absentStudents.length
        : Math.max(0, capacity - present - excused);

    return {
      capacity,
      present,
      onTime,
      late,
      excused,
      absent,
    };
  }, [
    absentStudents.length,
    approvedLeaves,
    challenge?.session.totalStudents,
    enrolledStudents.length,
    liveAttendees,
    liveSession?.totalStudents,
  ]);

  const sortedRecent = useMemo(
    () =>
      [...liveAttendees]
        .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
        .slice(0, 10),
    [liveAttendees]
  );

  const sessionInfo = liveSession || challenge?.session || statusSession;
  const sessionStatus =
    liveSession?.status || challenge?.session.status || statusSession?.status || 'ACTIVE';
  const isClosed = sessionStatus === 'CLOSED';
  const todayJakarta = getJakartaTodayString();
  const isScheduledDifferentDay = Boolean(
    sessionInfo?.date && String(sessionInfo.date).trim() && String(sessionInfo.date).trim() !== todayJakarta
  );
  const displayQrProgress =
    challenge && challenge.qrDurationSeconds > 0
      ? Math.min(100, Math.max(0, (qrRemainingSec / challenge.qrDurationSeconds) * 100))
      : 0;

  return (
    <View style={styles.root}>
      {/* Sticky Minimal Top Navigation */}
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          onPress={onBack}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          hitSlop={8}
        >
          <Ionicons name="arrow-back" size={20} color={colors.text} />
          <Text style={styles.backText}>Kembali</Text>
        </Pressable>

        <StatusBadge status={sessionStatus} size="sm" />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          {/* Session Info Banner */}
          {sessionInfo ? (
            <AppCard padding="md" style={styles.headerCard}>
              <View style={styles.headerTop}>
                <View style={styles.classPill}>
                  <Text style={styles.classPillText}>
                    {formatDisplayClass(sessionInfo.className)}
                  </Text>
                </View>
                <Text style={styles.meetingTag}>{sessionInfo.moduleCode}</Text>
              </View>

              <Text style={styles.courseTitle}>{sessionInfo.courseName}</Text>
              {sessionInfo.moduleTitle ? (
                <Text style={styles.moduleSubtitle}>{sessionInfo.moduleTitle}</Text>
              ) : null}

              <View style={styles.metaGrid}>
                <MetaChip
                  icon="business-outline"
                  label={
                    sessionInfo.laboratoryName || sessionInfo.room || 'Laboratorium'
                  }
                />
                <MetaChip
                  icon="calendar-outline"
                  label={formatSessionDate(sessionInfo.date)}
                />
                <MetaChip
                  icon="time-outline"
                  label={`${sessionInfo.startTime} - ${sessionInfo.endTime} WIB`}
                />
                <MetaChip
                  icon="person-outline"
                  label={`Asprak: ${sessionInfo.assistantName}`}
                />
              </View>
            </AppCard>
          ) : null}

          {/* Error / Unavailable Notice */}
          {errorMsg ? (
            <AppCard padding="md" style={styles.errorCard}>
              <View style={styles.errorRow}>
                <Ionicons name="alert-circle-outline" size={20} color={colors.danger} />
                <View style={styles.unavailableCopy}>
                  <Text style={styles.unavailableTitle}>
                    {challenge
                      ? 'Pembaruan QR Mengalami Kendala'
                      : 'Gagal Menghubungi Server Presensi'}
                  </Text>
                  <Text style={styles.errorText}>{errorMsg}</Text>
                </View>
              </View>
              <AppButton
                label="Coba Muat Ulang Status"
                variant="secondary"
                size="sm"
                icon="refresh-outline"
                loading={loading}
                onPress={() => {
                  if (challenge) {
                    void fetchChallenge({ forceRefreshQr: true });
                  } else {
                    void loadChallengeStatus();
                  }
                }}
              />
            </AppCard>
          ) : null}

          {/* Main Grid / Pre-open Gate */}
          {!isClosed && (loading && !challenge) ? (
            <AppCard padding="lg" style={styles.gateCard}>
              <View style={styles.skeletonCenter}>
                <SkeletonBlock width={qrSize} height={qrSize} borderRadius={radius.lg} />
              </View>
            </AppCard>
          ) : !isClosed && Boolean(challenge) ? (
            <View style={[styles.qrGrid, width >= 780 && styles.qrGridWide]}>
              {/* QR Code Projection Card */}
              <AppCard padding="lg" style={[styles.qrCard, width >= 780 && styles.flexCol]}>
                <View style={styles.cardHeaderRow}>
                  <View>
                    <Text style={styles.sectionOverline}>SCAN QR CODE PRESENSI</Text>
                    <Text style={styles.cardCaption}>
                      Tampilkan di layar proyektor ruang praktikum
                    </Text>
                  </View>
                  {refreshingQr ? (
                    <ActivityIndicator size="small" color={colors.accent} />
                  ) : null}
                </View>

                {loading && !challenge ? (
                  <View style={styles.skeletonCenter}>
                    <SkeletonBlock width={qrSize} height={qrSize} borderRadius={radius.lg} />
                  </View>
                ) : challenge ? (
                  <View style={styles.qrCenter}>
                    <QrCodeSvg value={challenge.qrPayload} size={qrSize} />

                    {/* Countdown Progress Bar */}
                    <View style={styles.ttlBlock}>
                      <View style={styles.ttlRow}>
                        <Text style={styles.ttlLabel}>Rotasi QR otomatis</Text>
                        <Text style={styles.ttlValue}>{qrRemainingSec} detik</Text>
                      </View>
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            { width: `${displayQrProgress}%` },
                          ]}
                        />
                      </View>
                    </View>
                  </View>
                ) : null}

                <AppButton
                  label="Refresh QR Sekarang"
                  variant="secondary"
                  icon="refresh-outline"
                  loading={refreshingQr}
                  disabled={loading}
                  fullWidth
                  onPress={() => {
                    void fetchChallenge({ forceRefreshQr: true });
                  }}
                />
              </AppCard>

              {/* 6-Digit Manual Code Card */}
              <AppCard padding="lg" style={[styles.manualCard, width >= 780 && styles.flexCol]}>
                <View>
                  <Text style={styles.sectionOverline}>KODE PRESENSI MANUAL</Text>
                  <Text style={styles.cardCaption}>
                    Alternatif bagi praktikan apabila kamera terkendala
                  </Text>
                </View>

                {loading && !challenge ? (
                  <SkeletonBlock width="100%" height={84} borderRadius={radius.md} />
                ) : challenge ? (
                  <View style={styles.codeBox}>
                    <Text style={styles.manualCodeDigits} selectable>
                      {challenge.manualCode}
                    </Text>
                    <Text style={styles.codeExpiryText}>
                      Berlaku {formatCountdown(manualRemainingSec)} lagi
                    </Text>
                  </View>
                ) : null}

                <View style={styles.codeActions}>
                  <AppButton
                    label={copiedRecently ? 'Tersalin' : 'Salin Kode'}
                    variant="primary"
                    icon={copiedRecently ? 'checkmark-outline' : 'copy-outline'}
                    disabled={!challenge || loading}
                    onPress={() => {
                      void handleCopyCode();
                    }}
                    style={styles.flexBtn}
                  />
                  <AppButton
                    label="Regenerate"
                    variant="secondary"
                    icon="sync-outline"
                    loading={regeneratingCode}
                    disabled={!challenge || loading}
                    onPress={() => {
                      void fetchChallenge({ regenerateManualCode: true });
                    }}
                    style={styles.flexBtn}
                  />
                </View>

                <View style={styles.securityNote}>
                  <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
                  <Text style={styles.securityNoteText}>
                    Token diacak dan diverifikasi server. Satu praktikan hanya tercatat satu kali per sesi.
                  </Text>
                </View>
              </AppCard>
            </View>
          ) : !isClosed && !errorMsg ? (
            <AppCard padding="lg" style={styles.gateCard}>
              <View style={styles.gateIconCircle}>
                <Ionicons name="lock-closed-outline" size={26} color={colors.warningDark} />
              </View>
              <Text style={styles.gateTitle}>Presensi Mahasiswa Belum Dibuka</Text>
              <Text style={styles.gateSubtitle}>
                {sessionStatus === 'ACTIVE'
                  ? 'Sesi praktikum sudah aktif (Berlangsung), tetapi mahasiswa belum bisa scan QR atau memasukkan kode 6 digit sebelum Anda membukanya.'
                  : 'Sesi praktikum masih berstatus Belum Dibuka. Anda dapat langsung memulai sesi dan membuka presensi dari sini.'}
              </Text>

              {isScheduledDifferentDay && sessionInfo ? (
                <View style={styles.dateWarningBanner}>
                  <Ionicons name="calendar-outline" size={16} color={colors.warningDark} />
                  <Text style={styles.dateWarningText}>
                    Jadwal sesi tercatat untuk {formatSessionDate(sessionInfo.date)}, sedangkan hari ini {formatSessionDate(todayJakarta)} (WIB). Pastikan Anda memang ingin membuka presensi sekarang.
                  </Text>
                </View>
              ) : null}

              <AppButton
                label={
                  openingAttendance
                    ? 'Membuka Presensi...'
                    : 'Buka Presensi (Terbitkan QR & Kode)'
                }
                variant="accent"
                size="lg"
                icon="qr-code-outline"
                loading={openingAttendance}
                fullWidth
                onPress={handleOpenAttendance}
              />
            </AppCard>
          ) : isClosed ? (
            <AppCard padding="lg" style={styles.closedNoticeCard}>
              <Ionicons name="lock-closed" size={24} color={colors.textMuted} />
              <Text style={styles.closedTitle}>Sesi Praktikum Telah Ditutup</Text>
              <Text style={styles.closedSubtitle}>
                Seluruh QR Code dan kode presensi manual untuk sesi ini sudah dinonaktifkan.
              </Text>
            </AppCard>
          ) : null}

          {/* Real-Time Monitoring Card */}
          <AppCard padding="md" style={styles.monitoringCard}>
            <View style={styles.monitoringHeader}>
              <View>
                <Text style={styles.monitoringTitle}>Monitoring Kehadiran Real-Time</Text>
                <Text style={styles.monitoringSubtitle}>
                  Total terdaftar: {metrics.capacity} praktikan
                </Text>
              </View>

              <AppButton
                label="Lihat Daftar"
                variant="secondary"
                size="sm"
                icon="people-outline"
                onPress={() => setRecapVisible(true)}
              />
            </View>

            <View style={styles.kpiRow}>
              <KpiTile
                value={metrics.onTime}
                label="Tepat Waktu"
                toneBg={colors.successSoft}
                toneFg={colors.successDark}
              />
              <KpiTile
                value={metrics.late}
                label="Terlambat"
                toneBg={colors.warningSoft}
                toneFg={colors.warningDark}
              />
              <KpiTile
                value={metrics.excused}
                label="Izin"
                toneBg={colors.accentSoft}
                toneFg={colors.accentDark}
              />
              <KpiTile
                value={metrics.absent}
                label="Belum Hadir"
                toneBg={colors.surfaceSubtle}
                toneFg={colors.textSecondary}
              />
            </View>

            {sortedRecent.length > 0 ? (
              <View style={styles.recentBlock}>
                <Text style={styles.recentHeader}>CHECK-IN TERBARU</Text>
                {sortedRecent.map((item) => (
                  <View key={item.id} style={styles.recentRow}>
                    <View style={styles.recentInfo}>
                      <Text style={styles.recentName} numberOfLines={1}>
                        {item.studentName}
                      </Text>
                      <Text style={styles.recentMeta}>
                        NIM {item.studentNim || '-'} · {item.attendedAt} ·{' '}
                        {item.verificationMethod === 'MANUAL_CODE' ? 'Kode 6 Digit' : 'QR Scan'}
                      </Text>
                    </View>
                    <StatusBadge
                      status={item.attendanceStatus || 'ON_TIME'}
                      size="sm"
                    />
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.emptyRecentText}>
                Belum ada praktikan yang melakukan presensi pada sesi ini.
              </Text>
            )}

            {/* Daftar Praktikan yang Belum Hadir */}
            <View style={styles.recentBlock}>
              <Text style={styles.recentHeader}>
                BELUM HADIR ({absentStudents.length > 0 ? absentStudents.length : metrics.absent})
              </Text>
              {absentStudents.length > 0 ? (
                absentStudents.slice(0, 12).map((stu) => (
                  <View key={stu.uid} style={styles.recentRow}>
                    <View style={styles.recentInfo}>
                      <Text style={styles.recentName} numberOfLines={1}>
                        {stu.name}
                      </Text>
                      <Text style={styles.recentMeta}>
                        NIM {stu.nim || '-'} · {formatDisplayClass(stu.classCode || stu.className)}
                      </Text>
                    </View>
                    <View style={styles.absentPill}>
                      <Text style={styles.absentPillText}>Belum Hadir</Text>
                    </View>
                  </View>
                ))
              ) : enrolledStudents.length > 0 ? (
                <Text style={styles.allPresentText}>
                  Seluruh praktikan terdaftar di kelas ini sudah hadir atau memiliki izin disetujui.
                </Text>
              ) : (
                <Text style={styles.emptyRecentText}>
                  {metrics.absent > 0
                    ? `${metrics.absent} praktikan belum melakukan presensi.`
                    : 'Semua praktikan pada sesi ini telah tercatat.'}
                </Text>
              )}
              {absentStudents.length > 12 ? (
                <Pressable onPress={() => setRecapVisible(true)} style={styles.viewMoreAbsent}>
                  <Text style={styles.viewMoreAbsentText}>
                    Lihat {absentStudents.length - 12} praktikan lainnya di Rekap →
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </AppCard>

          {/* Session Actions Footer */}
          <View style={styles.footerActions}>
            {!isClosed && Boolean(challenge) ? (
              <AppButton
                label={lockingAttendance ? 'Mengunci Presensi...' : 'Kunci / Tutup Presensi'}
                variant="secondary"
                icon="pause-circle-outline"
                loading={lockingAttendance}
                fullWidth
                onPress={handleLockAttendance}
              />
            ) : null}
            {!isClosed ? (
              <AppButton
                label={closingSession ? 'Menutup Sesi...' : 'Tutup Sesi Praktikum'}
                variant="danger"
                icon="lock-closed-outline"
                loading={closingSession}
                fullWidth
                onPress={handleCloseSession}
              />
            ) : null}
          </View>
        </View>
      </ScrollView>

      <AttendanceSummaryModal
        visible={recapVisible}
        session={liveSession}
        records={liveAttendees}
        approvedLeaves={approvedLeaves}
        onClose={() => setRecapVisible(false)}
      />
    </View>
  );
};

/**
 * Chip ringkas untuk menampilkan satu informasi metadata sesi (ikon dan label).
 * - Tugas: Merender pill metadata seperti nama lab, tanggal, jam, atau nama asisten.
 * - Mengurus: Tampilan ikon Ionicons dan teks satu baris dengan pemotongan otomatis.
 * - Berkaitan dengan: Header kartu informasi sesi di `AssistantQrSessionView`.
 */
const MetaChip: React.FC<{
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
}> = ({ icon, label }) => (
  <View style={styles.metaChip}>
    <Ionicons name={icon} size={14} color={colors.textMuted} />
    <Text style={styles.metaChipText} numberOfLines={1}>
      {label}
    </Text>
  </View>
);

/**
 * Ubin statistik KPI kehadiran untuk monitoring sesi secara real-time.
 * - Tugas: Menampilkan angka dan label kategori kehadiran (Tepat Waktu, Terlambat, Izin, Belum Hadir).
 * - Mengurus: Tampilan kartu KPI dengan warna latar dan teks sesuai kategori.
 * - Berkaitan dengan: Bagian monitoring kehadiran pada `AssistantQrSessionView`.
 */
const KpiTile: React.FC<{
  value: number;
  label: string;
  toneBg: string;
  toneFg: string;
}> = ({ value, label, toneBg, toneFg }) => (
  <View style={[styles.kpiTile, { backgroundColor: toneBg }]}>
    <Text style={[styles.kpiValue, { color: toneFg }]}>{value}</Text>
    <Text style={[styles.kpiLabel, { color: toneFg }]} numberOfLines={1}>
      {label}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl * 2,
  },
  container: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    gap: spacing.md,
  },
  headerCard: {
    gap: spacing.xs,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  classPill: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  classPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  meetingTag: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  courseTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    lineHeight: 26,
  },
  moduleSubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  metaChipText: {
    fontSize: 12,
    color: colors.textSecondary,
    maxWidth: 220,
  },
  errorCard: {
    borderColor: '#FECACA',
    backgroundColor: colors.dangerSoft,
    gap: spacing.sm,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  unavailableCopy: {
    flex: 1,
    gap: 2,
  },
  unavailableTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.dangerDark,
  },
  errorText: {
    fontSize: 13,
    color: colors.dangerDark,
    fontWeight: '500',
  },
  qrGrid: {
    gap: spacing.md,
  },
  qrGridWide: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  flexCol: {
    flex: 1,
  },
  qrCard: {
    gap: spacing.md,
  },
  manualCard: {
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  sectionOverline: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: colors.primaryDark,
  },
  cardCaption: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  skeletonCenter: {
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  qrCenter: {
    alignItems: 'center',
    gap: spacing.md,
  },
  ttlBlock: {
    width: '100%',
    gap: 6,
  },
  ttlRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  ttlLabel: {
    fontSize: 12,
    color: colors.textMuted,
  },
  ttlValue: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSubtle,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
  },
  codeBox: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderDark,
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    gap: 6,
  },
  manualCodeDigits: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: 8,
    color: colors.primary,
    fontVariant: ['tabular-nums'],
    fontFamily: Platform.select({
      ios: 'Menlo',
      android: 'monospace',
      default: 'monospace',
    }),
  },
  codeExpiryText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  codeActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: colors.surfaceSubtle,
    padding: spacing.sm + 2,
    borderRadius: radius.sm,
  },
  securityNoteText: {
    flex: 1,
    fontSize: 11,
    color: colors.textMuted,
    lineHeight: 16,
  },
  gateCard: {
    alignItems: 'center',
    gap: spacing.md,
  },
  gateIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.warningSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gateTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  gateSubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  dateWarningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    width: '100%',
  },
  dateWarningText: {
    flex: 1,
    fontSize: 12,
    color: colors.warningDark,
    lineHeight: 17,
  },
  closedNoticeCard: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  closedTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  closedSubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
  },
  monitoringCard: {
    gap: spacing.md,
  },
  monitoringHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  monitoringTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  monitoringSubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 1,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  kpiTile: {
    flex: 1,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
  },
  kpiValue: {
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  recentBlock: {
    gap: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  recentHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceSubtle,
    gap: spacing.sm,
  },
  recentInfo: {
    flex: 1,
  },
  recentName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  recentMeta: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 1,
  },
  emptyRecentText: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: spacing.md,
  },
  absentPill: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderDark,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  absentPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  allPresentText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.successDark,
    paddingVertical: spacing.xs,
  },
  viewMoreAbsent: {
    paddingVertical: spacing.xs + 2,
    alignItems: 'center',
  },
  viewMoreAbsentText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accentDark,
  },
  footerActions: {
    marginTop: spacing.xs,
    gap: spacing.sm,
  },
  pressed: {
    opacity: 0.72,
  },
});

export default AssistantQrSessionView;
