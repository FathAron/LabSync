import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../../styles/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface AppInputProps extends TextInputProps {
  label?: string;
  helperText?: string;
  errorText?: string | null;
  leftIcon?: IconName;
  rightIcon?: IconName;
  onRightIconPress?: () => void;
  rightIconLabel?: string;
}

/**
 * Komponen input teks kustom dengan label, ikon kiri/kanan, teks bantuan, dan pesan error.
 * - **Tugas**: Merender `TextInput` terbungkus label, tombol ikon kanan opsional, serta tampilan fokus dan validasi error.
 * - **Mengurus**: State internal `focused`, gaya border/latar saat fokus atau error, penerusan event `onFocus`/`onBlur`, dan aksi `onRightIconPress`.
 * - **Berkaitan dengan**: Token tema pada `../../styles/theme` (`colors`, `radius`, `spacing`), `@expo/vector-icons` (`Ionicons`), serta form autentikasi dan input data lainnya.
 */
export const AppInput: React.FC<AppInputProps> = ({
  label,
  helperText,
  errorText,
  leftIcon,
  rightIcon,
  onRightIconPress,
  rightIconLabel,
  style,
  onFocus,
  onBlur,
  ...rest
}) => {
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.group}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View
        style={[
          styles.inputWrap,
          focused && styles.inputWrapFocused,
          Boolean(errorText) && styles.inputWrapError,
        ]}
      >
        {leftIcon ? (
          <Ionicons
            name={leftIcon}
            size={18}
            color={focused ? colors.accent : colors.textMuted}
            style={styles.leftIcon}
          />
        ) : null}

        <TextInput
          placeholderTextColor={colors.textMuted}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, style]}
          {...rest}
        />

        {rightIcon && onRightIconPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={rightIconLabel ?? 'Ubah'}
            onPress={onRightIconPress}
            hitSlop={10}
            style={styles.rightBtn}
          >
            <Ionicons name={rightIcon} size={19} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {errorText ? (
        <Text style={styles.errorText}>{errorText}</Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  group: {
    marginBottom: spacing.md,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    marginBottom: 6,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  inputWrapFocused: {
    backgroundColor: colors.surface,
    borderColor: colors.accent,
    borderWidth: 1.5,
  },
  inputWrapError: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerSoft,
  },
  leftIcon: {
    marginRight: spacing.sm,
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
    paddingVertical: spacing.sm,
  },
  rightBtn: {
    paddingLeft: spacing.sm,
  },
  helperText: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 4,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.danger,
    marginTop: 4,
  },
});

export default AppInput;
