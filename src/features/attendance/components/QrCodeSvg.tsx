import React, { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { colors, radius, shadows } from '../../../styles/theme';

// Menggunakan core pure-JS `qrcode` agar tidak menarik modul Node (stream/fs/canvas) di React Native Metro
// eslint-disable-next-line @typescript-eslint/no-require-imports
const QRCore = require('qrcode/lib/core/qrcode') as {
  create: (
    text: string,
    options?: { errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' }
  ) => {
    modules: {
      size: number;
      get: (row: number, col: number) => number;
    };
  };
};

interface QrCodeSvgProps {
  value: string;
  size?: number;
  quietZoneModules?: number;
  fgColor?: string;
  bgColor?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Merender QR Code presensi beresolusi tinggi menggunakan SVG tunggal
 * dengan quiet zone putih yang cukup dan kontras tinggi agar mudah dipindai
 * dari jarak beberapa meter di ruang praktikum.
 */
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 240,
  quietZoneModules = 3,
  fgColor = '#091A30',
  bgColor = '#FFFFFF',
  style,
}) => {
  const { pathData, totalModules } = useMemo(() => {
    const safeValue = value?.trim() || 'labsync://empty';
    const qr = QRCore.create(safeValue, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const total = count + quietZoneModules * 2;
    const parts: string[] = [];

    for (let row = 0; row < count; row += 1) {
      let col = 0;
      while (col < count) {
        if (qr.modules.get(row, col)) {
          const startCol = col;
          while (col < count && qr.modules.get(row, col)) {
            col += 1;
          }
          const runLen = col - startCol;
          const x = startCol + quietZoneModules;
          const y = row + quietZoneModules;
          parts.push(`M${x},${y}h${runLen}v1h-${runLen}z`);
        } else {
          col += 1;
        }
      }
    }

    return {
      pathData: parts.join(''),
      totalModules: total,
    };
  }, [quietZoneModules, value]);

  return (
    <View
      style={[
        styles.frame,
        {
          backgroundColor: bgColor,
          padding: 14,
        },
        style,
      ]}
      accessibilityRole="image"
      accessibilityLabel="QR Code Presensi Praktikum"
    >
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${totalModules} ${totalModules}`}
      >
        <Rect
          x={0}
          y={0}
          width={totalModules}
          height={totalModules}
          fill={bgColor}
        />
        <Path d={pathData} fill={fgColor} />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    ...shadows.card,
  },
});

export default QrCodeSvg;
