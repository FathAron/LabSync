import React, { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, shadows } from '../../../styles/theme';
import { loadSafeSvgModule } from '../../../utils/safeExpoModules';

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
 * Merender QR Code presensi beresolusi tinggi menggunakan SVG tunggal (atau fallback grid View murni
 * bila `react-native-svg` belum terkompilasi pada native binary dev client).
 * - Tugas: Mengonversi string payload QR menjadi matriks modul dan merendernya dalam bingkai kartu QR.
 * - Mengurus: Kalkulasi path SVG, quiet zone, ukuran modul responsif, serta fallback rendering View.
 * - Berkaitan dengan: `qrcode/lib/core/qrcode`, `loadSafeSvgModule`, dan `AssistantQrSessionView`.
 */
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 240,
  quietZoneModules = 3,
  fgColor = '#2C2718',
  bgColor = '#FFFFFF',
  style,
}) => {
  const svgMod = loadSafeSvgModule();

  const { pathData, totalModules, rows } = useMemo(() => {
    const safeValue = value?.trim() || 'labsync://empty';
    const qr = QRCore.create(safeValue, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const total = count + quietZoneModules * 2;
    const parts: string[] = [];
    const matrix: boolean[][] = [];

    for (let row = 0; row < count; row += 1) {
      const rowCells: boolean[] = [];
      for (let col = 0; col < count; col += 1) {
        rowCells.push(Boolean(qr.modules.get(row, col)));
      }
      matrix.push(rowCells);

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
      rows: matrix,
    };
  }, [quietZoneModules, value]);

  const SvgComp = svgMod?.default;
  const RectComp = svgMod?.Rect;
  const PathComp = svgMod?.Path;
  const moduleSize = Math.max(2, Math.floor(size / totalModules));
  const quietPx = quietZoneModules * moduleSize;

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
      {SvgComp && RectComp && PathComp ? (
        <SvgComp
          width={size}
          height={size}
          viewBox={`0 0 ${totalModules} ${totalModules}`}
        >
          <RectComp
            x={0}
            y={0}
            width={totalModules}
            height={totalModules}
            fill={bgColor}
          />
          <PathComp d={pathData} fill={fgColor} />
        </SvgComp>
      ) : (
        <View
          style={{
            padding: quietPx,
            backgroundColor: bgColor,
          }}
        >
          {rows.map((cells, rowIdx) => (
            <View key={rowIdx} style={{ flexDirection: 'row' }}>
              {cells.map((filled, colIdx) => (
                <View
                  key={colIdx}
                  style={{
                    width: moduleSize,
                    height: moduleSize,
                    backgroundColor: filled ? fgColor : bgColor,
                  }}
                />
              ))}
            </View>
          ))}
        </View>
      )}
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
