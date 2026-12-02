import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from '../../styles/theme';

interface SuccessCheckmarkProps {
  size?: number;
  tone?: 'success' | 'warning';
}

export const SuccessCheckmark: React.FC<SuccessCheckmarkProps> = ({
  size = 76,
  tone = 'success',
}) => {
  const [scale] = useState(() => new Animated.Value(0.75));
  const [opacity] = useState(() => new Animated.Value(0));

  const fg = tone === 'warning' ? colors.warning : colors.success;
  const bg = tone === 'warning' ? colors.warningSoft : colors.successSoft;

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
        <Svg width={size * 0.72} height={size * 0.72} viewBox="0 0 48 48" fill="none">
          <Circle cx="24" cy="24" r="21" stroke={fg} strokeWidth="2.5" />
          <Path
            d="M15.5 24.5L21 30L32.5 18.5"
            stroke={fg}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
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
