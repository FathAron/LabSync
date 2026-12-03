import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Linking,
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
import { QrAttendanceConfirmSheet } from '../../src/features/attendance/components/QrAttendanceConfirmSheet';
import { AttendanceResultView } from '../../src/features/attendance/components/AttendanceResultView';
import {
  GeofenceStatusCard,
  issueFromAttendanceApiError,
  issueFromLocationFailure,
  type GeofenceUiIssue,
} from '../../src/features/attendance/components/GeofenceStatusCard';
import { useApp } from '../../src/context/AppContext';
import {
  parseLabSyncQrPayload,
  submitStudentAttendanceChallenge,
  verifyStudentAttendanceChallenge,
} from '../../src/services/attendanceQrService';
import { getVerifiedAttendanceLocation } from '../../src/services/locationService';
import {
  loadSafeCameraModule,
  triggerHapticImpactMedium,
  triggerHapticNotification,
  type BarcodeScanPayload,
  type ExpoCameraModuleShape,
} from '../../src/utils/safeExpoModules';
import type {
  AttendanceSubmitResult,
  AttendanceVerifyResult,
} from '../../src/types/models';
import { colors, radius, spacing } from '../../src/styles/theme';

const VIEWFINDER_SIZE = 252;

interface NativeCameraViewportProps {
  cameraMod: ExpoCameraModuleShape;
  torchEnabled: boolean;
  verifying: boolean;
  scanError: string | null;
  scanLineY: Animated.Value;
  topInset: number;
  bottomInset: number;
  onBack: () => void;
  onToggleTorch: () => void;
  onBarcodeScanned: (result: BarcodeScanPayload) => void;
  onGoManual: () => void;
  onResetScanError: () => void;
}

/**
 * Komponen viewport kamera native untuk memindai QR Code presensi serta menangani izin kamera.
 * - Tugas: Menampilkan pratinjau kamera, overlay viewfinder, kontrol flash, pesan error, atau layar izin kamera.
 * - Mengurus: State izin kamera dari cameraMod.useCameraPermissions(), torch, animasi garis scan, dan UI kontrol.
 * - Berkaitan dengan: StudentQrScannerScreen, ExpoCameraModuleShape, AppButton, dan Linking.openSettings.
 */
const NativeCameraViewport: React.FC<NativeCameraViewportProps> = ({
  cameraMod,
  torchEnabled,
  verifying,
  scanError,
  scanLineY,
  topInset,
  bottomInset,
  onBack,
  onToggleTorch,
  onBarcodeScanned,
  onGoManual,
  onResetScanError,
}) => {
  const [permission, requestPermission] = cameraMod.useCameraPermissions();
  const CameraView = cameraMod.CameraView;

  if (!permission || !permission.granted) {
    const canAskAgain = permission?.canAskAgain ?? true;
    const isDenied = Boolean(permission && !permission.granted && !permission.canAskAgain);

    return (
      <View style={styles.permissionScreen}>
        <AppCard padding="lg" style={styles.permissionCard}>
          <View style={styles.permissionIcon}>
            <Ionicons name="camera-outline" size={30} color={colors.primary} />
          </View>
          <Text style={styles.permissionTitle}>
            {isDenied ? 'Izin Kamera Dinonaktifkan' : 'Izinkan Akses Kamera'}
          </Text>
          <Text style={styles.permissionDesc}>
            {isDenied
              ? 'Aktifkan izin kamera pada pengaturan perangkat untuk memindai QR Code presensi, atau gunakan kode manual 6 digit.'
              : 'LabSync menggunakan kamera perangkat hanya untuk memindai QR Code presensi resmi di laboratorium.'}
          </Text>

          <View style={styles.permissionActions}>
            {canAskAgain ? (
              <AppButton
                label="Aktifkan Kamera"
                icon="camera"
                variant="primary"
                fullWidth
                onPress={() => {
                  void requestPermission();
                }}
              />
            ) : (
              <AppButton
                label="Buka Pengaturan Perangkat"
                icon="settings-outline"
                variant="primary"
                fullWidth
                onPress={() => {
                  void Linking.openSettings();
                }}
              />
            )}

            <AppButton
              label="Masukkan Kode Manual 6 Digit"
              icon="keypad-outline"
              variant="secondary"
              fullWidth
              onPress={onGoManual}
            />

            <AppButton
              label="Kembali"
              variant="ghost"
              fullWidth
              onPress={onBack}
            />
          </View>
        </AppCard>
      </View>
    );
  }

  return (
    <View style={styles.scannerRoot}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torchEnabled}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={onBarcodeScanned}
      />

      {/* Overlay framing */}
      <View style={[styles.overlayLayer, { paddingTop: Math.max(topInset, spacing.md) }]}>
        {/* Top Control Bar */}
        <View style={styles.topControls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Kembali"
            onPress={onBack}
            style={({ pressed }) => [styles.circleControl, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </Pressable>

          <View style={styles.titlePill}>
            <Ionicons name="scan-outline" size={15} color="#FFFFFF" />
            <Text style={styles.titlePillText}>Scan QR Presensi</Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={torchEnabled ? 'Matikan flash' : 'Nyalakan flash'}
            onPress={onToggleTorch}
            style={({ pressed }) => [
              styles.circleControl,
              torchEnabled && styles.circleControlActive,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name={torchEnabled ? 'flash' : 'flash-outline'}
              size={20}
              color="#FFFFFF"
            />
          </Pressable>
        </View>

        {/* Center Viewfinder Square */}
        <View style={styles.centerZone}>
          <View style={styles.viewfinderBox}>
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />

            {!verifying && !scanError ? (
              <Animated.View
                style={[
                  styles.scanLine,
                  { transform: [{ translateY: scanLineY }] },
                ]}
              />
            ) : null}
          </View>

          <Text style={styles.instructionText}>
            {verifying
              ? 'Memeriksa QR & memvalidasi posisi GPS di laboratorium...'
              : 'Arahkan kamera ke QR Code presensi dari Asprak'}
          </Text>
        </View>

        {/* Bottom Drawer: Error or Manual Alternative */}
        <View
          style={[
            styles.bottomPanel,
            { paddingBottom: Math.max(bottomInset + spacing.md, spacing.xl) },
          ]}
        >
          {scanError ? (
            <View style={styles.errorBox}>
              <View style={styles.errorHeader}>
                <Ionicons name="alert-circle" size={18} color="#FCA5A5" />
                <Text style={styles.errorText}>{scanError}</Text>
              </View>
              <View style={styles.errorActions}>
                <AppButton
                  label="Pindai Ulang"
                  variant="accent"
                  size="sm"
                  icon="refresh-outline"
                  onPress={onResetScanError}
                  style={styles.flexBtn}
                />
                <AppButton
                  label="Kode Manual"
                  variant="secondary"
                  size="sm"
                  icon="keypad-outline"
                  onPress={onGoManual}
                  style={styles.flexBtn}
                />
              </View>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={onGoManual}
              style={({ pressed }) => [styles.manualPillBtn, pressed && styles.pressed]}
            >
              <Ionicons name="keypad-outline" size={18} color={colors.primary} />
              <Text style={styles.manualPillText}>Masukkan Kode Presensi 6 Digit</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
};

/**
 * Layar pemindai QR Code presensi praktikan dengan validasi GPS geofence dan konfirmasi akhir.
 * - Tugas: Mengelola alur scan QR, validasi format LabSync, verifikasi geofence, sheet konfirmasi, dan hasil presensi.
 * - Mengurus: State torch, verifying, retryingGeofence, submitting, scanError, geofenceIssue, verifiedChallenge, dan submitResult.
 * - Berkaitan dengan: attendanceQrService, locationService, safeExpoModules, NativeCameraViewport, dan QrAttendanceConfirmSheet.
 */
export default function StudentQrScannerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast } = useApp();
  const params = useLocalSearchParams<{ sessionId?: string | string[] }>();
  const targetSessionId = Array.isArray(params.sessionId)
    ? params.sessionId[0]
    : params.sessionId;

  const cameraMod = loadSafeCameraModule();
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [retryingGeofence, setRetryingGeofence] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [geofenceIssue, setGeofenceIssue] = useState<GeofenceUiIssue | null>(null);
  const [verifiedChallenge, setVerifiedChallenge] =
    useState<AttendanceVerifyResult | null>(null);
  const [lastScannedQrData, setLastScannedQrData] = useState<string>('');
  const [submitResult, setSubmitResult] =
    useState<AttendanceSubmitResult | null>(null);

  const scanLockRef = useRef(false);
  const [scanLineY] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let active = true;
    let loop: Animated.CompositeAnimation | null = null;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active || reduced) return;
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(scanLineY, {
              toValue: VIEWFINDER_SIZE - 8,
              duration: 1800,
              easing: Easing.inOut(Easing.ease),
              useNativeDriver: true,
            }),
            Animated.timing(scanLineY, {
              toValue: 4,
              duration: 1800,
              easing: Easing.inOut(Easing.ease),
              useNativeDriver: true,
            }),
          ])
        );
        loop.start();
      })
      .catch(() => {});

    return () => {
      active = false;
      loop?.stop();
    };
  }, [scanLineY]);

  /**
   * Mengatur ulang seluruh state pemindai QR agar praktikan dapat memindai ulang.
   * - Tugas: Membuka kunci scanLockRef dan membersihkan error, masalah geofence, serta challenge terverifikasi.
   * - Mengurus: Ref scanLockRef dan state scanError, geofenceIssue, verifiedChallenge, lastScannedQrData.
   * - Berkaitan dengan: NativeCameraViewport, GeofenceStatusCard, dan QrAttendanceConfirmSheet.
   */
  const resetScanner = useCallback(() => {
    scanLockRef.current = false;
    setScanError(null);
    setGeofenceIssue(null);
    setVerifiedChallenge(null);
    setLastScannedQrData('');
  }, []);

  /**
   * Memverifikasi data QR Code yang dipindai bersama koordinat GPS terhadap geofence laboratorium.
   * - Tugas: Mengambil lokasi GPS akurat lalu memanggil backend untuk memvalidasi token QR dan radius lokasi.
   * - Mengurus: State verifying, retryingGeofence, scanError, geofenceIssue, dan verifiedChallenge.
   * - Berkaitan dengan: getVerifiedAttendanceLocation, verifyStudentAttendanceChallenge, dan GeofenceStatusCard.
   */
  const verifyQrWithGeofence = useCallback(
    async (rawData: string, isRetry = false) => {
      if (isRetry) setRetryingGeofence(true);
      else setVerifying(true);
      setScanError(null);

      try {
        // 1. Ambil koordinat GPS terbaru dengan akurasi tinggi
        const locRes = await getVerifiedAttendanceLocation();
        if (!locRes.ok) {
          setGeofenceIssue(issueFromLocationFailure(locRes));
          return;
        }

        // 2. Verifikasi token QR + radius geofence di backend
        const verifyRes = await verifyStudentAttendanceChallenge({
          method: 'QR',
          qrData: rawData,
          sessionId: targetSessionId,
          location: locRes.location,
        });

        if (!verifyRes.ok || !verifyRes.data) {
          if (verifyRes.errorCode === 'NETWORK_ERROR') {
            setGeofenceIssue(null);
            setScanError(
              'Presensi sementara tidak tersedia. Silakan hubungi Asprak.'
            );
            return;
          }
          const geoErr = issueFromAttendanceApiError(verifyRes);
          if (geoErr) {
            setGeofenceIssue(geoErr);
            return;
          }
          setGeofenceIssue(null);
          setScanError(verifyRes.message || 'QR Code gagal diverifikasi.');
          return;
        }

        if (verifyRes.data.alreadyAttended) {
          setGeofenceIssue(null);
          setScanError(
            'Anda sudah tercatat hadir pada sesi praktikum ini sebelumnya.'
          );
          return;
        }

        setGeofenceIssue(null);
        setVerifiedChallenge(verifyRes.data);
      } finally {
        setVerifying(false);
        setRetryingGeofence(false);
      }
    },
    [targetSessionId]
  );

  /**
   * Menangani hasil pemindaian barcode dari kamera dan memulai verifikasi presensi LabSync.
   * - Tugas: Mengunci pemindaian ganda, mem-parsing payload QR LabSync, memberi umpan balik haptik, lalu memverifikasi.
   * - Mengurus: Ref scanLockRef dan state scanError serta lastScannedQrData.
   * - Berkaitan dengan: parseLabSyncQrPayload, triggerHapticNotification, triggerHapticImpactMedium, dan verifyQrWithGeofence.
   */
  const handleBarcodeScanned = useCallback(
    async (result: BarcodeScanPayload) => {
      if (scanLockRef.current || verifiedChallenge || submitResult || geofenceIssue) {
        return;
      }
      const rawData = String(result?.data || '').trim();
      if (!rawData) return;

      scanLockRef.current = true;
      setScanError(null);

      const parsed = parseLabSyncQrPayload(rawData);
      if (!parsed) {
        triggerHapticNotification('error');
        setScanError(
          'QR Code ini bukan format presensi LabSync. Arahkan kamera ke QR yang ditampilkan oleh Asprak.'
        );
        return;
      }

      triggerHapticImpactMedium();

      setLastScannedQrData(rawData);
      await verifyQrWithGeofence(rawData, false);
    },
    [geofenceIssue, submitResult, verifiedChallenge, verifyQrWithGeofence]
  );

  /**
   * Mengirimkan konfirmasi akhir presensi QR beserta catatan praktikan setelah validasi GPS ulang.
   * - Tugas: Mengambil lokasi GPS segar dan mengeksekusi submit presensi QR ke server.
   * - Mengurus: State submitting, verifiedChallenge, geofenceIssue, scanError, submitResult, serta toast error.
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
        method: 'QR',
        qrData: lastScannedQrData,
        sessionId: verifiedChallenge.sessionId,
        notes,
        location: freshLoc.location,
      });

      if (!res.ok || !res.data) {
        setVerifiedChallenge(null);
        if (res.errorCode === 'NETWORK_ERROR') {
          const msg = 'Presensi sementara tidak tersedia. Silakan hubungi Asprak.';
          showToast(msg, 'error');
          setScanError(msg);
          return;
        }
        const geoErr = issueFromAttendanceApiError(res);
        if (geoErr) {
          setGeofenceIssue(geoErr);
          return;
        }
        showToast(res.message || 'Presensi gagal disimpan.', 'error');
        setScanError(res.message);
        return;
      }

      setVerifiedChallenge(null);
      setGeofenceIssue(null);
      setSubmitResult(res.data);
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * Mengalihkan praktikan dari pemindai QR ke layar input kode presensi manual 6 digit.
   * - Tugas: Menavigasi ke rute /student/attendance dengan membawa sessionId jika tersedia.
   * - Mengurus: Navigasi router Expo untuk metode presensi alternatif.
   * - Berkaitan dengan: expo-router dan layar StudentManualAttendanceScreen (/student/attendance).
   */
  const handleGoManual = () => {
    router.push({
      pathname: '/student/attendance',
      params: targetSessionId ? { sessionId: targetSessionId } : undefined,
    });
  };

  if (submitResult) {
    return (
      <View style={[styles.resultScreen, { paddingBottom: insets.bottom }]}>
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
            if (lastScannedQrData) {
              void verifyQrWithGeofence(lastScannedQrData, true);
            } else {
              resetScanner();
            }
          }}
          onBack={() => {
            resetScanner();
            router.back();
          }}
        />
      </ScrollView>
    );
  }

  if (!cameraMod) {
    return (
      <View style={styles.permissionScreen}>
        <AppCard padding="lg" style={styles.permissionCard}>
          <View style={styles.permissionIcon}>
            <Ionicons name="qr-code-outline" size={30} color={colors.primary} />
          </View>
          <Text style={styles.permissionTitle}>Kamera QR Belum Tersedia di Build Ini</Text>
          <Text style={styles.permissionDesc}>
            Aplikasi saat ini berjalan pada build native yang belum memuat modul kamera QR terbaru.
            Anda tetap dapat melakukan presensi menggunakan Kode 6 Digit dengan validasi GPS, atau
            buka melalui Expo Go / Development Build terbaru.
          </Text>

          <View style={styles.permissionActions}>
            <AppButton
              label="Masukkan Kode Manual 6 Digit"
              icon="keypad-outline"
              variant="primary"
              fullWidth
              onPress={handleGoManual}
            />

            <AppButton
              label="Kembali"
              variant="ghost"
              fullWidth
              onPress={() => router.back()}
            />
          </View>
        </AppCard>
      </View>
    );
  }

  return (
    <View style={styles.scannerRoot}>
      <NativeCameraViewport
        cameraMod={cameraMod}
        torchEnabled={torchEnabled}
        verifying={verifying}
        scanError={scanError}
        scanLineY={scanLineY}
        topInset={insets.top}
        bottomInset={insets.bottom}
        onBack={() => router.back()}
        onToggleTorch={() => setTorchEnabled((prev) => !prev)}
        onBarcodeScanned={(res) => {
          void handleBarcodeScanned(res);
        }}
        onGoManual={handleGoManual}
        onResetScanError={resetScanner}
      />

      <QrAttendanceConfirmSheet
        visible={Boolean(verifiedChallenge)}
        verified={verifiedChallenge}
        submitting={submitting}
        onCancel={resetScanner}
        onConfirm={(notes) => {
          void handleConfirmSubmit(notes);
        }}
      />
    </View>
  );
}

const CORNER_LEN = 26;
const CORNER_THICKNESS = 4;

const styles = StyleSheet.create({
  resultScreen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  geofenceScreen: {
    flexGrow: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  permissionScreen: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  permissionCard: {
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
    alignItems: 'center',
    gap: spacing.md,
  },
  permissionIcon: {
    width: 60,
    height: 60,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  permissionDesc: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  permissionActions: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  scannerRoot: {
    flex: 1,
    backgroundColor: '#090F1A',
  },
  overlayLayer: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    backgroundColor: 'rgba(9, 15, 26, 0.36)',
  },
  topControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  circleControl: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleControlActive: {
    backgroundColor: colors.accent,
    borderColor: '#93C5FD',
  },
  titlePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  titlePillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  centerZone: {
    alignItems: 'center',
    gap: spacing.lg,
  },
  viewfinderBox: {
    width: VIEWFINDER_SIZE,
    height: VIEWFINDER_SIZE,
    position: 'relative',
    backgroundColor: 'transparent',
  },
  corner: {
    position: 'absolute',
    width: CORNER_LEN,
    height: CORNER_LEN,
    borderColor: '#FFFFFF',
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderTopLeftRadius: radius.md,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderTopRightRadius: radius.md,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderBottomLeftRadius: radius.md,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderBottomRightRadius: radius.md,
  },
  scanLine: {
    position: 'absolute',
    left: 12,
    right: 12,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: '#FC75B4',
  },
  instructionText: {
    color: '#FFFDF9',
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.68)',
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  bottomPanel: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  manualPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.md,
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
  },
  manualPillText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
  errorBox: {
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.45)',
    padding: spacing.md,
    gap: spacing.md,
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  errorText: {
    flex: 1,
    color: '#FEE2E2',
    fontSize: 13,
    lineHeight: 19,
  },
  errorActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
  pressed: {
    opacity: 0.78,
  },
});
