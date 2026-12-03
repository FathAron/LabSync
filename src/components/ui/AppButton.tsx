import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, shadows } from '../../styles/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export type AppButtonVariant =
  | 'primary'
  | 'accent'
  | 'secondary'
  | 'danger'
  | 'success'
  | 'ghost';

export type AppButtonSize = 'sm' | 'md' | 'lg';

interface AppButtonProps {
  label: string;
  onPress: () => void;
  variant?: AppButtonVariant;
  size?: AppButtonSize;
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const VARIANT_MAP: Record<
  AppButtonVariant,
  { bg: string; border: string; fg: string; pressedBg: string }
> = {
  primary: {
    bg: colors.primary,
    border: colors.primary,
    fg: colors.primaryText,
    pressedBg: colors.primaryPressed,
  },
  accent: {
    bg: colors.accent,
    border: colors.accent,
    fg: '#FFFFFF',
    pressedBg: colors.accentDark,
  },
  secondary: {
    bg: colors.surface,
    border: colors.borderDark,
    fg: colors.text,
    pressedBg: colors.surfaceSubtle,
  },
  danger: {
    bg: colors.dangerSoft,
    border: '#FECACA',
    fg: colors.danger,
    pressedBg: '#FEE2E2',
  },
  success: {
    bg: colors.success,
    border: colors.success,
    fg: '#FFFFFF',
    pressedBg: colors.successDark,
  },
  ghost: {
    bg: 'transparent',
    border: 'transparent',
    fg: colors.textSecondary,
    pressedBg: colors.surfaceSubtle,
  },
};

const SIZE_MAP: Record<
  AppButtonSize,
  { minHeight: number; px: number; py: number; fontSize: number; iconSize: number }
> = {
  sm: { minHeight: 38, px: spacing.md, py: 6, fontSize: 13, iconSize: 16 },
  md: { minHeight: 46, px: spacing.lg, py: 10, fontSize: 14, iconSize: 18 },
  lg: { minHeight: 52, px: spacing.xl, py: 12, fontSize: 15, iconSize: 19 },
};

/**
 * Komponen tombol serbaguna dengan dukungan varian warna, ukuran, ikon, dan status loading.
 * - **Tugas**: Merender tombol interaktif (`Pressable`) lengkap dengan indikator aktivitas saat `loading`, ikon opsional di kiri/kanan, serta dukungan aksesibilitas.
 * - **Mengurus**: Tampilan UI tombol berdasarkan peta `VARIANT_MAP` dan `SIZE_MAP`, status nonaktif (`disabled`/`loading`), serta penanganan event `onPress`.
 * - **Berkaitan dengan**: Token tema pada `../../styles/theme` (`colors`, `radius`, `spacing`, `shadows`), `@expo/vector-icons` (`Ionicons`), serta berbagai screen dan modal aplikasi.
 */
export const AppButton: React.FC<AppButtonProps> = ({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconRight,
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  accessibilityLabel,
}) => {
  const tokens = VARIANT_MAP[variant];
  const dims = SIZE_MAP[size];
  const isBlocked = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isBlocked, busy: loading }}
      disabled={isBlocked}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: dims.minHeight,
          paddingHorizontal: dims.px,
          paddingVertical: dims.py,
          backgroundColor: pressed && !isBlocked ? tokens.pressedBg : tokens.bg,
          borderColor: tokens.border,
          width: fullWidth ? '100%' : undefined,
        },
        variant === 'primary' || variant === 'accent' ? shadows.subtle : null,
        isBlocked && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <View style={styles.row}>
          <ActivityIndicator size="small" color={tokens.fg} />
          <Text style={[styles.label, { fontSize: dims.fontSize, color: tokens.fg }]}>
            {label}
          </Text>
        </View>
      ) : (
        <View style={styles.row}>
          {icon ? (
            <Ionicons name={icon} size={dims.iconSize} color={tokens.fg} />
          ) : null}
          <Text
            style={[styles.label, { fontSize: dims.fontSize, color: tokens.fg }]}
            numberOfLines={1}
          >
            {label}
          </Text>
          {iconRight ? (
            <Ionicons name={iconRight} size={dims.iconSize} color={tokens.fg} />
          ) : null}
        </View>
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  label: {
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  disabled: {
    opacity: 0.55,
  },
});

export default AppButton;
