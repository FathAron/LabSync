import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppButton, AppInput } from '../../../components/ui';
import StatusBadge from '../../../components/StatusBadge';
import { colors, radius, spacing, shadows } from '../../../styles/theme';
import { formatSessionDate } from '../../../utils/dateUtils';
import { formatDisplayClass } from '../../../utils/classUtils';
import type { AttendanceVerifyResult } from '../../../types/models';

interface QrAttendanceConfirmSheetProps {
  visible: boolean;
  verified: AttendanceVerifyResult | null;
  submitting?: boolean;
  onConfirm: (notes: string) => void;
  onCancel: () => void;
}

/**
 * Pembungkus modal/bottom-sheet konfirmasi presensi setelah QR atau kode manual terverifikasi.
 * - Tugas: Mengontrol visibilitas modal dan me-reset state internal saat sesi/metode verifikasi berubah.
 * - Mengurus: Siklus render `QrAttendanceConfirmSheetBody` berdasarkan prop `visible` dan `verified`.
 * - Berkaitan dengan: `QrAttendanceConfirmSheetBody` dan layar scan/input presensi mahasiswa.
 */
export const QrAttendanceConfirmSheet: React.FC<QrAttendanceConfirmSheetProps> = ({
  visible,
  verified,
  submitting = false,
  onConfirm,
  onCancel,
}) => {
  if (!visible || !verified) return null;

  return (
    <QrAttendanceConfirmSheetBody
      key={`${verified.sessionId}_${verified.method}`}
      visible={visible}
      verified={verified}
      submitting={submitting}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
};

/**
 * Isi modal/bottom-sheet konfirmasi presensi praktikan.
 * - Tugas: Menampilkan detail sesi, identitas praktikan, status geofencing GPS, info keterlambatan/izin, input catatan opsional, dan tombol konfirmasi.
 * - Mengurus: State `notes`, tata letak responsif (bottom sheet pada layar sempit / dialog pada layar lebar), serta aksi `onConfirm` dan `onCancel`.
 * - Berkaitan dengan: `QrAttendanceConfirmSheet`, `StatusBadge`, dan tipe `AttendanceVerifyResult`.
 */
const QrAttendanceConfirmSheetBody: React.FC<
  Omit<QrAttendanceConfirmSheetProps, 'verified'> & { verified: AttendanceVerifyResult }
> = ({
  visible,
  verified,
  submitting = false,
  onConfirm,
  onCancel,
}) => {
  const { width, height } = useWindowDimensions();
  const isCompact = width < 600;
  const [notes, setNotes] = useState('');

  const { session, student, punctuality, method, attendedAtWib, geofence } = verified;
  const isLate = punctuality.attendanceStatus === 'LATE';
  const isExcused = punctuality.attendanceStatus === 'EXCUSED';
  const moduleLabel = [session.moduleCode, session.moduleTitle]
    .filter(Boolean)
    .join(' · ');

  return (
    <Modal
      visible={visible}
      transparent
      animationType={isCompact ? 'slide' : 'fade'}
      onRequestClose={onCancel}
    >
      <View
        style={[
          styles.overlay,
          {
            justifyContent: isCompact ? 'flex-end' : 'center',
            padding: isCompact ? 0 : spacing.lg,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tutup konfirmasi presensi"
          onPress={onCancel}
          style={StyleSheet.absoluteFill}
        />

        <View
          style={[
            styles.sheet,
            {
              width: isCompact ? width : Math.min(width - 32, 480),
              maxHeight: height * 0.88,
            },
            isCompact && styles.bottomSheet,
          ]}
        >
          {isCompact ? (
            <View style={styles.handleWrap}>
              <View style={styles.handle} />
            </View>
          ) : null}

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            {/* Header + Verified Pill */}
            <View style={styles.topHeader}>
              <View style={styles.methodPill}>
                <Ionicons
                  name={method === 'QR' ? 'qr-code-outline' : 'keypad-outline'}
                  size={14}
                  color={colors.accent}
                />
                <Text style={styles.methodText}>
                  {method === 'QR' ? 'QR Terverifikasi' : 'Kode 6 Digit Terverifikasi'}
                </Text>
              </View>
              <StatusBadge status={punctuality.attendanceStatus} size="sm" />
            </View>

            <Text style={styles.title}>{session.courseName}</Text>
            {moduleLabel ? <Text style={styles.subtitle}>{moduleLabel}</Text> : null}

            {/* STATUS: LOKASI TERVERIFIKASI (GEOFENCING VALID) */}
            {geofence?.valid ? (
              <View style={styles.geofenceCard}>
                <View style={styles.geofenceHeader}>
                  <View style={styles.geofenceTitleRow}>
                    <Ionicons
                      name="shield-checkmark"
                      size={16}
                      color={colors.successDark}
                    />
                    <Text style={styles.geofenceStatusTitle}>
                      STATUS: LOKASI TERVERIFIKASI
                    </Text>
                  </View>
                  <View style={styles.geofenceValidPill}>
                    <Text style={styles.geofenceValidText}>VALID</Text>
                  </View>
                </View>

                <View style={styles.geofenceRows}>
                  <Text style={styles.geofenceRowText}>
                    Lab: <Text style={styles.geofenceBold}>{geofence.laboratoryName}</Text>
                  </Text>
                  <Text style={styles.geofenceRowText}>
                    GPS:{' '}
                    <Text style={styles.geofenceBold}>
                      Aktif{typeof geofence.accuracyMeters === 'number' ? ` (±${geofence.accuracyMeters} m)` : ''}
                    </Text>{' '}
                    · Jarak:{' '}
                    <Text style={styles.geofenceBold}>
                      {Math.round(geofence.distanceMeters)} m / {Math.round(geofence.radiusMeters)} m
                    </Text>
                  </Text>
                </View>
              </View>
            ) : null}

            {/* Detail Sesi */}
            <View style={styles.metaCard}>
              <View style={styles.metaRow}>
                <Ionicons name="business-outline" size={16} color={colors.textMuted} />
                <Text style={styles.metaText}>
                  {session.laboratoryName || session.room || 'Laboratorium'}
                  {session.className ? ` · ${formatDisplayClass(session.className)}` : ''}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Ionicons name="calendar-outline" size={16} color={colors.textMuted} />
                <Text style={styles.metaText}>
                  {formatSessionDate(session.date)} · {session.startTime} - {session.endTime} WIB
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Ionicons name="person-outline" size={16} color={colors.textMuted} />
                <Text style={styles.metaText}>Asprak: {session.assistantName}</Text>
              </View>
              <View style={styles.metaRow}>
                <Ionicons name="time-outline" size={16} color={colors.textMuted} />
                <Text style={styles.metaText}>Waktu Server: {attendedAtWib}</Text>
              </View>
            </View>

            {/* Identitas Praktikan */}
            <View style={styles.studentCard}>
              <Text style={styles.sectionOverline}>IDENTITAS PRAKTIKAN</Text>
              <Text style={styles.studentName}>{student.name}</Text>
              <Text style={styles.studentMeta}>
                NIM {student.nim || '-'} · {formatDisplayClass(student.className) || '-'}
              </Text>
            </View>

            {/* Peringatan Keterlambatan / Info Izin */}
            {isLate ? (
              <View style={styles.lateNotice}>
                <Ionicons name="warning-outline" size={18} color={colors.warningDark} />
                <View style={styles.noticeContent}>
                  <Text style={styles.lateTitle}>
                    Presensi Tercatat Terlambat ({punctuality.lateMinutes} menit)
                  </Text>
                  <Text style={styles.lateDesc}>
                    Melewati batas toleransi {session.gracePeriodMinutes} menit.
                    {punctuality.potentialFineAmount > 0
                      ? ` Tagihan denda Rp ${punctuality.potentialFineAmount.toLocaleString('id-ID')} akan diterbitkan otomatis.`
                      : ''}
                  </Text>
                </View>
              </View>
            ) : isExcused ? (
              <View style={styles.excusedNotice}>
                <Ionicons name="information-circle-outline" size={18} color={colors.accentDark} />
                <Text style={styles.excusedText}>
                  Anda memiliki izin yang telah disetujui untuk sesi ini (bebas denda).
                </Text>
              </View>
            ) : null}

            <AppInput
              label="Catatan Kehadiran (Opsional)"
              placeholder="Contoh: Menggunakan laptop pribadi / duduk di meja B2"
              value={notes}
              onChangeText={setNotes}
              editable={!submitting}
              maxLength={140}
            />

            <View style={styles.actions}>
              <AppButton
                label="Batal"
                variant="secondary"
                onPress={onCancel}
                disabled={submitting}
                style={styles.cancelBtn}
              />
              <AppButton
                label={submitting ? 'Memvalidasi Lokasi & Menyimpan...' : 'LANJUTKAN PRESENSI'}
                variant="accent"
                icon="checkmark-circle-outline"
                loading={submitting}
                onPress={() => onConfirm(notes)}
                style={styles.confirmBtn}
              />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.modal,
    overflow: 'hidden',
  },
  bottomSheet: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.borderDark,
  },
  body: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  methodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  methodText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.accentDark,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    color: colors.text,
    lineHeight: 25,
  },
  geofenceCard: {
    backgroundColor: colors.successSoft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#6EE7B7',
    padding: spacing.md,
    gap: 6,
  },
  geofenceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  geofenceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  geofenceStatusTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.successDark,
  },
  geofenceValidPill: {
    backgroundColor: colors.success,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  geofenceValidText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  geofenceRows: {
    gap: 2,
  },
  geofenceRowText: {
    fontSize: 12,
    color: colors.successDark,
  },
  geofenceBold: {
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: -6,
  },
  metaCard: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  metaText: {
    flex: 1,
    fontSize: 13,
    color: colors.textSecondary,
  },
  studentCard: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#D6E2F0',
  },
  sectionOverline: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
    color: colors.primary,
    marginBottom: 4,
  },
  studentName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.primary,
  },
  studentMeta: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  lateNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  noticeContent: {
    flex: 1,
  },
  lateTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.warningDark,
  },
  lateDesc: {
    fontSize: 12,
    color: colors.warningDark,
    marginTop: 2,
    lineHeight: 17,
  },
  excusedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  excusedText: {
    flex: 1,
    fontSize: 12,
    color: colors.accentDark,
    lineHeight: 17,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  cancelBtn: {
    flex: 1,
  },
  confirmBtn: {
    flex: 1.7,
  },
});

export default QrAttendanceConfirmSheet;
