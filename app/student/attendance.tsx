import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton, AppCard } from '../../src/components/ui';
import { QrManualCodeInput } from '../../src/features/attendance/components/QrManualCodeInput';
import { QrAttendanceConfirmSheet } from '../../src/features/attendance/components/QrAttendanceConfirmSheet';
import { AttendanceResultView } from '../../src/features/attendance/components/AttendanceResultView';
import {
  GeofenceStatusCard,
  issueFromAttendanceApiError,
  issueFromLocationFailure,
  type GeofenceUiIssue,
} from '../../src/features/attendance/components/GeofenceStatusCard';
import { useStudentModule } from '../../src/features/student/useStudentModule';
import { useApp } from '../../src/context/AppContext';
import {
  submitStudentAttendanceChallenge,
  verifyStudentAttendanceChallenge,
} from '../../src/services/attendanceQrService';
import { getVerifiedAttendanceLocation } from '../../src/services/locationService';
import type {
  AttendanceSubmitResult,
  AttendanceVerifyResult,
} from '../../src/types/models';
import { CONTENT_MAX_WIDTH, colors, radius, spacing } from '../../src/styles/theme';
import { formatDisplayClass } from '../../src/utils/classUtils';

/**
 * Layar presensi manual 6 digit untuk praktikan dengan validasi lokasi geofence.
 * - Tugas: Menampilkan form kode presensi 6 digit, status geofence, sheet konfirmasi, dan hasil presensi.
 * - Mengurus: State kode manual, status verifikasi/submit, geofenceIssue, verifiedChallenge, serta submitResult.
 * - Berkaitan dengan: useStudentModule, useApp, attendanceQrService, locationService, dan layar /student/scanner.
 */
export default function StudentManualAttendanceScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast } = useApp();
  const { mySessions } = useStudentModule();

  const [sessionIdOverride, setSessionIdOverride] = useState<string | undefined>(
    undefined
  );
  const [clearedSessionLock, setClearedSessionLock] = useState(false);

  const params = useLocalSearchParams<{ sessionId?: string | string[] }>();
  const rawParamSessionId = Array.isArray(params.sessionId)
    ? params.sessionId[0]
    : params.sessionId;
  const targetSessionId = clearedSessionLock
    ? sessionIdOverride
    : sessionIdOverride ?? rawParamSessionId;

  const targetSession = useMemo(
    () =>
      targetSessionId
        ? mySessions.find((item) => String(item.id) === targetSessionId) ?? null
        : null,
    [mySessions, targetSessionId]
  );

  const [manualCode, setManualCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [retryingGeofence, setRetryingGeofence] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [geofenceIssue, setGeofenceIssue] = useState<GeofenceUiIssue | null>(null);
  const [verifiedChallenge, setVerifiedChallenge] =
    useState<AttendanceVerifyResult | null>(null);
  const [submitResult, setSubmitResult] =
    useState<AttendanceSubmitResult | null>(null);

  const isCodeComplete = manualCode.replace(/\D/g, '').length === 6;

  /**
   * Memvalidasi kode presensi 6 digit sekaligus memeriksa lokasi GPS terhadap geofence lab.
   * - Tugas: Mengambil lokasi GPS terbaru dan memverifikasi kode manual ke backend sebelum konfirmasi akhir.
   * - Mengurus: State errorText, verifying, retryingGeofence, geofenceIssue, dan verifiedChallenge.
   * - Berkaitan dengan: getVerifiedAttendanceLocation, verifyStudentAttendanceChallenge, dan GeofenceStatusCard.
   */
  const verifyCodeWithGeofence = async (isRetry = false) => {
    const clean = manualCode.replace(/\D/g, '');
    if (clean.length !== 6) {
      setErrorText('Masukkan lengkap 6 digit kode presensi dari Asprak.');
      return;
    }

    setErrorText(null);
    if (isRetry) setRetryingGeofence(true);
    else setVerifying(true);

    try {
      // 1. Ambil koordinat GPS terbaru dengan akurasi tinggi
      const locRes = await getVerifiedAttendanceLocation();
      if (!locRes.ok) {
        setGeofenceIssue(issueFromLocationFailure(locRes));
        return;
      }

      // 2. Verifikasi kode 6 digit + radius geofence di backend
      const res = await verifyStudentAttendanceChallenge({
        method: 'MANUAL_CODE',
        manualCode: clean,
        sessionId: targetSessionId,
        location: locRes.location,
      });

      if (!res.ok || !res.data) {
        if (res.errorCode === 'NETWORK_ERROR') {
          setGeofenceIssue(null);
          setErrorText(
            'Presensi sementara tidak tersedia. Silakan hubungi Asprak.'
          );
          return;
        }
        const geoErr = issueFromAttendanceApiError(res);
        if (geoErr) {
          setGeofenceIssue(geoErr);
          return;
        }
        setGeofenceIssue(null);
        setErrorText(res.message || 'Kode presensi tidak valid.');
        return;
      }

      if (res.data.alreadyAttended) {
        setGeofenceIssue(null);
        setErrorText('Anda sudah tercatat hadir pada sesi praktikum ini.');
        return;
      }

      setGeofenceIssue(null);
      setVerifiedChallenge(res.data);
    } finally {
      setVerifying(false);
      setRetryingGeofence(false);
    }
  };

  /**
   * Mengirimkan data presensi kode manual yang telah terverifikasi beserta catatan praktikan.
   * - Tugas: Mengambil ulang koordinat GPS segar lalu mengeksekusi submit presensi ke server.
   * - Mengurus: State submitting, verifiedChallenge, geofenceIssue, errorText, submitResult, serta toast notifikasi.
   * - Berkaitan dengan: getVerifiedAttendanceLocation, submitStudentAttendanceChallenge, dan QrAttendanceConfirmSheet.
   */
  const handleConfirmSubmit = async (notes: string) => {
    if (!verifiedChallenge || submitting) return;
    setSubmitting(true);
    try {
      // Validasi ulang koordinat GPS segar sebelum submit akhir
      const freshLoc = await getVerifiedAttendanceLocation();
      if (!freshLoc.ok) {
        setVerifiedChallenge(null);
        setGeofenceIssue(issueFromLocationFailure(freshLoc));
        return;
      }

      const res = await submitStudentAttendanceChallenge({
        method: 'MANUAL_CODE',
        manualCode: manualCode.replace(/\D/g, ''),
        sessionId: verifiedChallenge.sessionId,
        notes,
        location: freshLoc.location,
      });

      if (!res.ok || !res.data) {
        setVerifiedChallenge(null);
        if (res.errorCode === 'NETWORK_ERROR') {
          const msg = 'Presensi sementara tidak tersedia. Silakan hubungi Asprak.';
          showToast(msg, 'error');
          setErrorText(msg);
          return;
        }
        const geoErr = issueFromAttendanceApiError(res);
        if (geoErr) {
          setGeofenceIssue(geoErr);
          return;
        }
        showToast(res.message || 'Presensi gagal disimpan.', 'error');
        setErrorText(res.message);
        return;
      }

      setVerifiedChallenge(null);
      setGeofenceIssue(null);
      setSubmitResult(res.data);
    } finally {
      setSubmitting(false);
    }
  };

  if (submitResult) {
    return (
      <View style={[styles.root, { paddingBottom: insets.bottom }]}>
        <AttendanceResultView
          result={submitResult}
          onGoDashboard={() => router.replace('/student')}
          onGoHistory={() => router.replace('/student/history')}
          onGoPayments={() => router.replace('/student/payments')}
        />
      </View>
    );
  }

  if (geofenceIssue) {
    return (
      <ScrollView
        contentContainerStyle={[
          styles.geofenceScreen,
          {
            paddingTop: Math.max(insets.top + spacing.lg, spacing.xl),
            paddingBottom: Math.max(insets.bottom + spacing.xxl, 96),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <GeofenceStatusCard
          issue={geofenceIssue}
          retrying={retryingGeofence}
          onRetry={() => {
            void verifyCodeWithGeofence(true);
          }}
          onBack={() => {
            setGeofenceIssue(null);
            router.back();
          }}
        />
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + spacing.xxl, 96) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          {/* Top Navigation Link */}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
            hitSlop={8}
          >
            <Ionicons name="arrow-back" size={18} color={colors.text} />
            <Text style={styles.backText}>Kembali</Text>
          </Pressable>

          {/* Optional Targeted Session Header */}
          {targetSession ? (
            <AppCard padding="sm" style={styles.contextCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.contextLabel}>SESI DIPILIH</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setClearedSessionLock(true);
                    setSessionIdOverride(undefined);
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primaryDark }}>
                    Gunakan Sesi Lain
                  </Text>
                </Pressable>
              </View>
              <Text style={styles.contextCourse}>{targetSession.courseName}</Text>
              <Text style={styles.contextMeta}>
                {targetSession.moduleCode} · {targetSession.room} ·{' '}
                {formatDisplayClass(targetSession.className)}
              </Text>
            </AppCard>
          ) : null}

          {/* Manual 6-Digit Form */}
          <AppCard padding="lg" style={styles.formCard}>
            <View style={styles.headerBlock}>
              <View style={styles.iconCircle}>
                <Ionicons name="keypad-outline" size={24} color={colors.primary} />
              </View>
              <Text style={styles.title}>Kode Presensi 6 Digit</Text>
              <Text style={styles.subtitle}>
                Gunakan metode ini apabila kamera bermasalah atau QR Code tidak dapat dipindai.
              </Text>
            </View>

            <QrManualCodeInput
              value={manualCode}
              onChange={(next) => {
                setErrorText(null);
                setManualCode(next);
              }}
              disabled={verifying}
              errorText={errorText}
            />

            <AppButton
              label={verifying ? 'Memeriksa Kode & Lokasi GPS...' : 'Verifikasi & Lanjutkan'}
              variant="accent"
              size="lg"
              fullWidth
              icon="checkmark-circle-outline"
              loading={verifying}
              disabled={!isCodeComplete}
              onPress={() => {
                void verifyCodeWithGeofence(false);
              }}
            />

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>atau</Text>
              <View style={styles.dividerLine} />
            </View>

            <AppButton
              label="Pindai QR Code dengan Kamera"
              variant="secondary"
              fullWidth
              icon="qr-code-outline"
              onPress={() =>
                router.replace({
                  pathname: '/student/scanner',
                  params: targetSessionId ? { sessionId: targetSessionId } : undefined,
                })
              }
            />
          </AppCard>

          <View style={styles.infoNote}>
            <Ionicons name="shield-checkmark-outline" size={16} color={colors.textMuted} />
            <Text style={styles.infoNoteText}>
              Kode presensi berlaku sekitar 5 menit, memerlukan lokasi GPS dalam radius laboratorium, dan waktu kehadiran dicatat otomatis menggunakan waktu server.
            </Text>
          </View>
        </View>
      </ScrollView>

      <QrAttendanceConfirmSheet
        visible={Boolean(verifiedChallenge)}
        verified={verifiedChallenge}
        submitting={submitting}
        onCancel={() => setVerifiedChallenge(null)}
        onConfirm={(notes) => {
          void handleConfirmSubmit(notes);
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  geofenceScreen: {
    flexGrow: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  scrollContent: {
    flexGrow: 1,
    padding: spacing.lg,
  },
  container: {
    width: '100%',
    maxWidth: Math.min(CONTENT_MAX_WIDTH, 520),
    alignSelf: 'center',
    gap: spacing.md,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 6,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  contextCard: {
    backgroundColor: colors.primarySoft,
    borderColor: '#D6E2F0',
  },
  contextLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  contextCourse: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.primary,
  },
  contextMeta: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  formCard: {
    gap: spacing.lg,
  },
  headerBlock: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  infoNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  infoNoteText: {
    flex: 1,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.72,
  },
});
