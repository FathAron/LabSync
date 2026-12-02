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
