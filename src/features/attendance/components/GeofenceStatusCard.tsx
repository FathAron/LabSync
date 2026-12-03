import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppButton, AppCard } from '../../../components/ui';
import { openDeviceSettings } from '../../../services/permissionService';
import { colors, radius, spacing } from '../../../styles/theme';
import {
  type GeofenceIssueKind,
  type GeofenceUiIssue,
  issueFromAttendanceApiError,
  issueFromLocationFailure,
} from '../utils/geofenceErrors';

export {
  type GeofenceIssueKind,
  type GeofenceUiIssue,
  issueFromAttendanceApiError,
  issueFromLocationFailure,
};

interface GeofenceStatusCardProps {
  issue: GeofenceUiIssue;
  retrying?: boolean;
  onRetry: () => void;
  onBack: () => void;
}

/**
 * Kartu status kegagalan validasi lokasi GPS atau geofencing saat presensi.
 * - Tugas: Menampilkan alasan kendala lokasi (di luar area, GPS mati, izin ditolak, akurasi rendah, mock location, atau lab belum dikonfigurasi) beserta aksi pemulihan.
 * - Mengurus: Tampilan visual berbasis jenis `GeofenceIssueKind`, metrik jarak/radius/akurasi, dan tombol coba lagi atau buka pengaturan.
 * - Berkaitan dengan: `geofenceErrors.ts`, `openDeviceSettings` di `permissionService`, dan alur verifikasi presensi mahasiswa.
 */
export const GeofenceStatusCard: React.FC<GeofenceStatusCardProps> = ({
  issue,
  retrying = false,
  onRetry,
  onBack,
}) => {
  const isOutside = issue.kind === 'OUTSIDE_GEOFENCE';
  const isAmber = issue.kind === 'LOW_ACCURACY' || issue.kind === 'GPS_DISABLED';

  const tone = isAmber
    ? {
        bg: colors.warningSoft,
        border: '#FCD34D',
        fg: colors.warningDark,
        iconBg: '#FEF3C7',
        badgeText: 'LOKASI PERLU ULANG',
        iconName: 'navigate-outline' as const,
      }
    : {
        bg: colors.dangerSoft,
        border: '#FECDD3',
        fg: colors.dangerDark,
        iconBg: '#FFE4E6',
        badgeText: isOutside ? 'DI LUAR AREA' : 'VERIFIKASI LOKASI GAGAL',
        iconName: (isOutside ? 'location-outline' : 'alert-circle-outline') as
          | 'location-outline'
          | 'alert-circle-outline',
      };

  const titleMap: Record<GeofenceIssueKind, string> = {
    OUTSIDE_GEOFENCE: 'Anda Belum Berada di Area Laboratorium',
    LOW_ACCURACY: 'Lokasi Belum Cukup Akurat',
    GPS_DISABLED: 'GPS Perangkat Belum Aktif',
    PERMISSION_DENIED: 'Izin Akses Lokasi Diperlukan',
    MOCK_LOCATION: 'Lokasi Simulasi Terdeteksi',
    LAB_NOT_CONFIGURED: 'Lokasi Laboratorium Belum Dikonfigurasi',
  };

  const bodyMap: Record<GeofenceIssueKind, string> = {
    OUTSIDE_GEOFENCE:
      'Presensi hanya dapat dilakukan ketika Anda berada dalam radius lokasi laboratorium. Silakan menuju laboratorium tempat praktikum berlangsung dan coba kembali.',
    LOW_ACCURACY:
      issue.message ||
      'Lokasi belum cukup akurat. Pastikan GPS aktif dan coba kembali.',
    GPS_DISABLED:
      'GPS Anda belum aktif. Aktifkan lokasi perangkat untuk melanjutkan presensi.',
    PERMISSION_DENIED:
      'Izin akses lokasi diperlukan untuk memverifikasi kehadiran Anda di laboratorium.',
    MOCK_LOCATION: issue.message,
    LAB_NOT_CONFIGURED: issue.message,
  };

  return (
    <AppCard
      padding="lg"
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: tone.border },
      ]}
    >
      <View style={styles.headerCenter}>
        <View style={[styles.iconCircle, { backgroundColor: tone.iconBg }]}>
          <Ionicons name={tone.iconName} size={30} color={tone.fg} />
        </View>

        <View style={[styles.statusBadge, { backgroundColor: tone.bg, borderColor: tone.border }]}>
          <Text style={[styles.statusBadgeText, { color: tone.fg }]}>
            {tone.badgeText}
          </Text>
        </View>

        <Text style={styles.title}>{titleMap[issue.kind]}</Text>
        <Text style={styles.desc}>{bodyMap[issue.kind]}</Text>
      </View>

      {isOutside ? (
        <View style={styles.metricsBox}>
          <MetricRow
            label="Laboratorium"
            value={issue.laboratoryName || 'Laboratorium Praktikum'}
          />
          <MetricRow
            label="Jarak Anda Saat Ini"
            value={
              typeof issue.distanceMeters === 'number'
                ? `${Math.round(issue.distanceMeters)} meter`
                : '-'
            }
            highlightColor={colors.dangerDark}
          />
          <MetricRow
            label="Radius Maksimum"
            value={
              typeof issue.radiusMeters === 'number'
                ? `${Math.round(issue.radiusMeters)} meter`
                : '-'
            }
          />
          <MetricRow
            label="Status Lokasi"
            value="DI LUAR AREA"
            highlightColor={colors.dangerDark}
          />
        </View>
      ) : issue.kind === 'GPS_DISABLED' ? (
        <View style={styles.hintBox}>
          <Text style={styles.hintTitle}>Langkah mengaktifkan GPS di Android:</Text>
          <Text style={styles.hintText}>
            1. Buka panel Cepat / Pengaturan Lokasi perangkat Anda.{'\n'}
            2. Aktifkan Lokasi (GPS) dengan mode akurasi tinggi.{'\n'}
            3. Kembali ke layar ini lalu tekan tombol Coba Lagi.
          </Text>
        </View>
      ) : typeof issue.accuracyMeters === 'number' ? (
        <View style={styles.metricsBox}>
          <MetricRow
            label="Akurasi Sinyal GPS"
            value={`±${Math.round(issue.accuracyMeters)} meter`}
            highlightColor={colors.warningDark}
          />
        </View>
      ) : null}

      <View style={styles.actions}>
        {issue.kind !== 'LAB_NOT_CONFIGURED' ? (
          <AppButton
            label={
              retrying
                ? 'Memeriksa Lokasi GPS...'
                : issue.kind === 'LOW_ACCURACY'
                ? 'Ambil Lokasi Ulang'
                : 'Coba Lagi'
            }
            variant="accent"
            size="lg"
            icon="refresh-outline"
            loading={retrying}
            fullWidth
            onPress={onRetry}
          />
        ) : null}

        {issue.canOpenSettings ? (
          <AppButton
            label="Buka Pengaturan Lokasi"
            variant="secondary"
            size="md"
            icon="settings-outline"
            fullWidth
            onPress={() => {
              void openDeviceSettings();
            }}
          />
        ) : null}

        <AppButton
          label="Kembali"
          variant="secondary"
          size="md"
          icon="arrow-back-outline"
          fullWidth
          onPress={onBack}
        />
      </View>
    </AppCard>
  );
};

/**
 * Baris metrik detail geofencing (seperti nama lab, jarak, radius, atau akurasi GPS).
 * - Tugas: Merender satu baris label dan nilai dengan dukungan warna sorotan opsional.
 * - Mengurus: Tata letak baris metrik di dalam kotak informasi `GeofenceStatusCard`.
 * - Berkaitan dengan: Komponen `GeofenceStatusCard`.
 */
const MetricRow = ({
  label,
  value,
  highlightColor,
}: {
  label: string;
  value: string;
  highlightColor?: string;
}) => (
  <View style={styles.metricRow}>
    <Text style={styles.metricLabel}>{label}</Text>
    <Text
      style={[
        styles.metricValue,
        highlightColor ? { color: highlightColor } : null,
      ]}
    >
      {value}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  card: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    borderWidth: 1.5,
    gap: spacing.md,
  },
  headerCenter: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  statusBadge: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.primary,
    textAlign: 'center',
    marginTop: 4,
  },
  desc: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  metricsBox: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs + 2,
  },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  metricValue: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primary,
  },
  hintBox: {
    backgroundColor: colors.warningSoft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
    padding: spacing.md,
    gap: 4,
  },
  hintTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.warningDark,
  },
  hintText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.warningDark,
  },
  actions: {
    gap: spacing.sm,
  },
});
