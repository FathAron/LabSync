import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, shadows, spacing } from '../../styles/theme';

interface AppCardProps {
  children: React.ReactNode;
  highlighted?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
}

const PADDING_MAP = {
  none: 0,
  sm: spacing.md,
  md: spacing.lg,
  lg: spacing.xl,
};

/**
 * Komponen wadah kartu standar untuk mengelompokkan konten UI dengan border dan bayangan konsisten.
 * - **Tugas**: Merender kontainer `View` bergaya kartu dengan opsi padding (`none`, `sm`, `md`, `lg`) dan sorotan (`highlighted`).
 * - **Mengurus**: Tata letak dan gaya visual permukaan kartu (`children`, `padding`, `highlighted`, `style`) menggunakan `PADDING_MAP`.
 * - **Berkaitan dengan**: Token tema pada `../../styles/theme` (`colors`, `radius`, `shadows`, `spacing`) serta seluruh screen yang menampilkan panel informasi.
 */
export const AppCard: React.FC<AppCardProps> = ({
  children,
  highlighted = false,
  padding = 'md',
  style,
}) => {
  return (
    <View
      style={[
        styles.card,
        { padding: PADDING_MAP[padding] },
        highlighted && styles.highlighted,
        style,
      ]}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  highlighted: {
    borderColor: colors.accent,
    borderWidth: 1.5,
  },
});

export default AppCard;
