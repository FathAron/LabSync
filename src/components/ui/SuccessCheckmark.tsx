import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../styles/theme';
import { loadSafeSvgModule } from '../../utils/safeExpoModules';

interface SuccessCheckmarkProps {
  size?: number;
  tone?: 'success' | 'warning';
}

/**
 * Komponen ikon centang beranimasi untuk menandakan keberhasilan atau peringatan aksi.
 * - **Tugas**: Merender lingkaran centang dengan animasi spring dan fade-in, menggunakan SVG jika tersedia atau fallback `Ionicons`.
 * - **Mengurus**: Nilai animasi `scale` dan `opacity`, pengecekan `AccessibilityInfo.isReduceMotionEnabled()`, pemilihan warna `tone` (`success`/`warning`), serta pemuatan modul SVG aman.
 * - **Berkaitan dengan**: `loadSafeSvgModule` dari `../../utils/safeExpoModules`, token tema `../../styles/theme`, `@expo/vector-icons`, dan dialog/layar konfirmasi presensi.
 */
export const SuccessCheckmark: React.FC<SuccessCheckmarkProps> = ({
  size = 76,
  tone = 'success',
}) => {
  const [scale] = useState(() => new Animated.Value(0.75));
  const [opacity] = useState(() => new Animated.Value(0));

  const fg = tone === 'warning' ? colors.warning : colors.success;
  const bg = tone === 'warning' ? colors.warningSoft : colors.successSoft;
  const svgMod = loadSafeSvgModule();

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!mounted) return;
        if (reduced) {
          scale.setValue(1);
          opacity.setValue(1);
          return;
        }
        Animated.parallel([
          Animated.spring(scale, {
            toValue: 1,
            friction: 6,
            tension: 90,
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 1,
            duration: 220,
            useNativeDriver: true,
          }),
        ]).start();
      })
      .catch(() => {
        scale.setValue(1);
        opacity.setValue(1);
      });

    return () => {
      mounted = false;
    };
  }, [opacity, scale]);

  const SvgComp = svgMod?.default;
  const CircleComp = svgMod?.Circle;
  const PathComp = svgMod?.Path;

  return (
    <Animated.View
      style={[
        styles.wrapper,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
          opacity,
          transform: [{ scale }],
        },
      ]}
    >
      <View style={styles.inner}>
        {SvgComp && CircleComp && PathComp ? (
          <SvgComp width={size * 0.72} height={size * 0.72} viewBox="0 0 48 48" fill="none">
            <CircleComp cx="24" cy="24" r="21" stroke={fg} strokeWidth="2.5" />
            <PathComp
              d="M15.5 24.5L21 30L32.5 18.5"
              stroke={fg}
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </SvgComp>
        ) : (
          <View
            style={{
              width: size * 0.72,
              height: size * 0.72,
              borderRadius: (size * 0.72) / 2,
              borderWidth: 2.5,
              borderColor: fg,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="checkmark" size={size * 0.42} color={fg} />
          </View>
        )}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default SuccessCheckmark;
