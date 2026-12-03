import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, spacing } from '../styles/theme';

export interface StatusBadgeProps {
  status?: string;
  label?: string;
  dotColor?: string;
  bg?: string;
  fg?: string;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
}

const STATUS_MAP: Record<
  string,
  { label: string; bg: string; fg: string; dot: string }
> = {
  ACTIVE: {
    label: 'Berlangsung',
    bg: colors.successSoft,
    fg: colors.successDark,
    dot: colors.success,
  },
  PENDING: {
    label: 'Terjadwal',
    bg: colors.warningSoft,
    fg: colors.warningDark,
    dot: colors.warning,
  },
  CLOSED: {
    label: 'Selesai',
    bg: colors.neutralSoft,
    fg: colors.neutralDark,
    dot: colors.neutral,
  },
  ON_TIME: {
    label: 'Tepat Waktu',
    bg: colors.successSoft,
    fg: colors.successDark,
    dot: colors.success,
  },
  LATE: {
    label: 'Terlambat',
    bg: colors.warningSoft,
    fg: colors.warningDark,
    dot: colors.warning,
  },
  EXCUSED: {
    label: 'Izin Disetujui',
    bg: colors.accentSoft,
    fg: colors.accentDark,
    dot: colors.accent,
  },
  APPROVED: {
    label: 'Disetujui',
    bg: colors.successSoft,
    fg: colors.successDark,
    dot: colors.success,
  },
  REJECTED: {
    label: 'Ditolak',
    bg: colors.dangerSoft,
    fg: colors.dangerDark,
    dot: colors.danger,
  },
  PAID: {
    label: 'Lunas',
    bg: colors.successSoft,
    fg: colors.successDark,
    dot: colors.success,
  },
  UNPAID: {
    label: 'Belum Bayar',
    bg: colors.dangerSoft,
    fg: colors.dangerDark,
    dot: colors.danger,
  },
  WAIVED: {
    label: 'Dibebaskan',
    bg: colors.neutralSoft,
    fg: colors.neutralDark,
    dot: colors.neutral,
  },
};

/**
 * Tugas: Menampilkan badge status berbentuk pil dengan warna latar, warna teks, dan titik indikator opsional.
 * Mengurus: Pemetaan properti `status` ke metadata `STATUS_MAP` serta penyesuaian tampilan ukuran `sm` atau `md` dan override style.
 * Berkaitan dengan: Berbagai screen dan kartu yang menampilkan status sesi, presensi, perizinan, atau denda.
 */
const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label,
  dotColor,
  bg,
  fg,
  size = 'md',
  style,
}) => {
  const isSm = size === 'sm';
  const meta = status && STATUS_MAP[status] ? STATUS_MAP[status] : null;

  const displayLabel = label ?? meta?.label ?? status ?? '';
  const displayBg = bg ?? meta?.bg ?? colors.surfaceSubtle;
  const displayFg = fg ?? meta?.fg ?? colors.text;
  const displayDot = dotColor ?? meta?.dot;

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: displayBg },
        isSm && styles.badgeSm,
        style,
      ]}
    >
      {displayDot ? (
        <View
          style={[
            styles.dot,
            { backgroundColor: displayDot },
            isSm && styles.dotSm,
          ]}
        />
      ) : null}
      <Text style={[styles.label, { color: displayFg }, isSm && styles.labelSm]}>
        {displayLabel}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  badgeSm: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
    marginRight: 6,
  },
  dotSm: {
    width: 5,
    height: 5,
    marginRight: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  labelSm: {
    fontSize: 11,
    fontWeight: '600',
  },
});

export default StatusBadge;
