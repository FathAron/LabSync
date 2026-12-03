import React, { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  StyleSheet,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, radius } from '../../styles/theme';

interface SkeletonBlockProps {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Komponen placeholder animasi (skeleton loader) untuk menandai area konten yang sedang dimuat.
 * - **Tugas**: Merender blok `Animated.View` yang berkedip halus secara berulang kecuali jika pengguna mengaktifkan preferensi reduce motion.
 * - **Mengurus**: Nilai animasi `opacity`, pengecekan aksesibilitas `AccessibilityInfo.isReduceMotionEnabled()`, serta pembersihan loop animasi saat unmount.
 * - **Berkaitan dengan**: Token tema pada `../../styles/theme` (`colors`, `radius`), `react-native` (`Animated`, `AccessibilityInfo`), dan screen yang memuat data asinkron.
 */
export const SkeletonBlock: React.FC<SkeletonBlockProps> = ({
  width = '100%',
  height = 16,
  borderRadius = radius.sm,
  style,
}) => {
  const [opacity] = useState(() => new Animated.Value(0.65));

  useEffect(() => {
    let active = true;
    let loop: Animated.CompositeAnimation | null = null;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active || reduced) return;
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(opacity, {
              toValue: 0.35,
              duration: 700,
              useNativeDriver: true,
            }),
            Animated.timing(opacity, {
              toValue: 0.75,
              duration: 700,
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
  }, [opacity]);

  return (
    <Animated.View
      style={[
        styles.block,
        {
          width,
          height,
          borderRadius,
          opacity,
        },
        style,
      ]}
    />
  );
};

const styles = StyleSheet.create({
  block: {
    backgroundColor: colors.surfaceMuted,
  },
});

export default SkeletonBlock;
