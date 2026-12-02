import React, { useEffect, useRef } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputKeyPressEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../../../styles/theme';

interface QrManualCodeInputProps {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  errorText?: string | null;
}

const DIGIT_COUNT = 6;
type InputHandle = React.ComponentRef<typeof TextInput>;

export const QrManualCodeInput: React.FC<QrManualCodeInputProps> = ({
  value,
  onChange,
  disabled = false,
  autoFocus = true,
  errorText,
}) => {
  const inputRefs = useRef<(InputHandle | null)[]>([]);
  const normalized = value.replace(/\D/g, '').slice(0, DIGIT_COUNT);
  const digits = Array.from({ length: DIGIT_COUNT }, (_, idx) => normalized[idx] ?? '');

  useEffect(() => {
    if (!autoFocus) return;
    const timer = setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 180);
    return () => clearTimeout(timer);
  }, [autoFocus]);

  const setDigitAt = (index: number, rawInput: string) => {
    const clean = rawInput.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[index] = '';
      onChange(next.join(''));
      return;
    }

    // Paste atau auto-fill multi-digit
    if (clean.length > 1) {
      const merged = (normalized.slice(0, index) + clean).slice(0, DIGIT_COUNT);
      onChange(merged);
      const focusIdx = Math.min(DIGIT_COUNT - 1, merged.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = clean;
    const joined = next.join('');
    onChange(joined);
    if (index < DIGIT_COUNT - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (
    index: number,
    e: TextInputKeyPressEvent
  ) => {
    if (e.nativeEvent.key === 'Backspace' && !digits[index] && index > 0) {
      const next = [...digits];
      next[index - 1] = '';
      onChange(next.join(''));
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleClear = () => {
    onChange('');
    inputRefs.current[0]?.focus();
  };

  return (
    <View style={styles.container}>
      <View style={styles.boxRow}>
        {digits.map((digit, index) => {
          const isFilled = Boolean(digit);
          return (
            <TextInput
              key={index}
              ref={(el) => {
                inputRefs.current[index] = el;
              }}
              value={digit}
              onChangeText={(text) => setDigitAt(index, text)}
              onKeyPress={(e) => handleKeyPress(index, e)}
              editable={!disabled}
              keyboardType="number-pad"
              maxLength={6}
              selectTextOnFocus
              textContentType="oneTimeCode"
              accessibilityLabel={`Digit kode presensi ke-${index + 1}`}
              style={[
                styles.digitBox,
                isFilled && styles.digitBoxFilled,
                Boolean(errorText) && styles.digitBoxError,
              ]}
            />
          );
        })}
      </View>

      <View style={styles.helperRow}>
        <Text style={[styles.hintText, Boolean(errorText) && styles.errorText]}>
          {errorText || 'Masukkan 6 digit angka yang ditampilkan oleh Asprak'}
        </Text>

        {normalized.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hapus semua digit"
            onPress={handleClear}
            disabled={disabled}
            hitSlop={8}
            style={styles.clearBtn}
          >
            <Ionicons name="backspace-outline" size={15} color={colors.textSecondary} />
            <Text style={styles.clearText}>Hapus</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  boxRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  digitBox: {
    flex: 1,
    height: 58,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.borderDark,
    backgroundColor: colors.surfaceSubtle,
    textAlign: 'center',
    fontSize: 24,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  digitBoxFilled: {
    backgroundColor: colors.surface,
    borderColor: colors.accent,
  },
  digitBoxError: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerSoft,
  },
  helperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  hintText: {
    flex: 1,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 17,
  },
  errorText: {
    color: colors.danger,
    fontWeight: '500',
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
  },
  clearText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
});

export default QrManualCodeInput;
