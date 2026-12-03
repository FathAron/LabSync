import React, { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { triggerHapticNotification } from '../../../utils/safeExpoModules';
import { AppButton, AppCard, SuccessCheckmark } from '../../../components/ui';
import StatusBadge from '../../../components/StatusBadge';
import { CONTENT_MAX_WIDTH, colors, radius, spacing } from '../../../styles/theme';
import { formatSessionDate } from '../../../utils/dateUtils';
import { formatDisplayClass } from '../../../utils/classUtils';
import type { AttendanceSubmitResult } from '../../../types/models';

interface AttendanceResultViewProps {
  result: AttendanceSubmitResult;
  onGoDashboard: () => void;
  onGoHistory: () => void;
  onGoPayments?: () => void;
}

/**
 * Tampilan bukti hasil presensi praktikan setelah submit berhasil.
 * - Tugas: Menampilkan status ketepatan waktu/izin, detail sesi, validasi geofence GPS, info denda (jika terlambat), dan tombol navigasi lanjutan.
 * - Mengurus: UI struk presensi dari data `AttendanceSubmitResult` serta umpan balik haptik saat layar tampil.
 * - Berkaitan dengan: `triggerHapticNotification`, `StatusBadge`, `SuccessCheckmark`, dan alur submit presensi di layar `attendance`.
 */
export const AttendanceResultView: React.FC<AttendanceResultViewProps> = ({
  result,
  onGoDashboard,
  onGoHistory,
  onGoPayments,
}) => {
  const { record, session, fineInvoice } = result;
  const punctuality = record.attendanceStatus || 'ON_TIME';
  const isLate = punctuality === 'LATE';
  const isExcused = punctuality === 'EXCUSED';
  const moduleLabel = [session.moduleCode, session.moduleTitle]
    .filter(Boolean)
    .join(' · ');

  useEffect(() => {
    triggerHapticNotification(isLate ? 'warning' : 'success');
  }, [isLate]);

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.container}>
        <AppCard padding="lg" style={styles.card}>
          <View style={styles.heroCenter}>
            <SuccessCheckmark tone={isLate ? 'warning' : 'success'} />
            <Text style={styles.heroTitle}>
              {isExcused ? 'Izin Terverifikasi — Bebas Denda' : 'Presensi Berhasil Dicatat'}
            </Text>
            <Text style={styles.heroSubtitle}>
              {isExcused
                ? 'Pengajuan izin Anda sudah disetujui asisten sehingga tercatat dengan status Izin (bebas denda keterlambatan).'
                : isLate
                ? `Kehadiran tersimpan dengan catatan terlambat ${record.lateMinutes ?? 1} menit.`
                : 'Kehadiran Anda telah terverifikasi dan tercatat ke sistem.'}
            </Text>
            <StatusBadge status={punctuality} style={styles.statusBadge} />
          </View>

          <View style={styles.divider} />

          {/* Details Receipt */}
          <View style={styles.rows}>
            <DetailRow label="Nama Praktikan" value={record.studentName} />
            <DetailRow
              label="NIM / Kelas"
              value={`${record.studentNim || '-'} · ${formatDisplayClass(record.className) || '-'}`}
            />
            <DetailRow label="Mata Kuliah" value={session.courseName} />
            {moduleLabel ? <DetailRow label="Pertemuan / Modul" value={moduleLabel} /> : null}
            <DetailRow
              label="Laboratorium"
              value={session.laboratoryName || session.room || '-'}
            />
            <DetailRow
              label="Tanggal"
              value={formatSessionDate(session.date) || '-'}
            />
            <DetailRow label="Waktu Presensi" value={record.attendedAt || '-'} />
            <DetailRow
              label="Metode Verifikasi"
              value={
                record.verificationMethod === 'MANUAL_CODE'
                  ? 'Kode Presensi 6 Digit'
                  : 'QR Code Dinamis'
              }
            />
            {result.geofence ? (
              <DetailRow
                label="Validasi Lokasi GPS"
                value={`${Math.round(result.geofence.distanceMeters)} m (maks ${Math.round(
                  result.geofence.radiusMeters
                )} m) · VALID`}
              />
            ) : null}
          </View>

          {fineInvoice ? (
            <View style={styles.fineBox}>
              <Text style={styles.fineTitle}>
                Tagihan Denda Keterlambatan: Rp {fineInvoice.amount.toLocaleString('id-ID')}
              </Text>
              <Text style={styles.fineDesc}>
                Status saat ini Belum Bayar. Anda dapat melunasi langsung melalui menu Pembayaran Denda.
              </Text>
              {onGoPayments ? (
                <AppButton
                  label="Lihat Pembayaran Denda"
                  variant="secondary"
                  size="sm"
                  onPress={onGoPayments}
                  style={styles.fineBtn}
                />
              ) : null}
            </View>
          ) : null}

          <View style={styles.actions}>
            <AppButton
              label="Kembali ke Dashboard"
              variant="primary"
              fullWidth
              icon="home-outline"
              onPress={onGoDashboard}
            />
            <AppButton
              label="Lihat Riwayat Presensi"
              variant="secondary"
              fullWidth
              icon="time-outline"
              onPress={onGoHistory}
            />
          </View>
        </AppCard>
      </View>
    </ScrollView>
  );
};

/**
 * Baris pasangan label-nilai pada rincian bukti presensi.
 * - Tugas: Merender satu baris informasi presensi dengan perataan kiri untuk label dan kanan untuk nilai.
 * - Mengurus: Tata letak fleksibel antara teks label dan teks nilai.
 * - Berkaitan dengan: Daftar rincian di dalam `AttendanceResultView`.
 */
const DetailRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={styles.detailRow}>
    <Text style={styles.detailLabel}>{label}</Text>
    <Text style={styles.detailValue}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    padding: spacing.lg,
    justifyContent: 'center',
  },
  container: {
    width: '100%',
    maxWidth: Math.min(CONTENT_MAX_WIDTH, 520),
    alignSelf: 'center',
  },
  card: {
    gap: spacing.lg,
  },
  heroCenter: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  heroTitle: {
    fontSize: 21,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  heroSubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 340,
  },
  statusBadge: {
    marginTop: spacing.xs,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
  rows: {
    gap: spacing.sm,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  detailLabel: {
    fontSize: 13,
    color: colors.textMuted,
    flex: 1,
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    flex: 1.4,
    textAlign: 'right',
  },
  fineBox: {
    backgroundColor: colors.warningSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: spacing.xs,
  },
  fineTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.warningDark,
  },
  fineDesc: {
    fontSize: 12,
    color: colors.warningDark,
    lineHeight: 17,
  },
  fineBtn: {
    marginTop: spacing.xs,
    alignSelf: 'flex-start',
  },
  actions: {
    gap: spacing.sm,
  },
});

export default AttendanceResultView;
