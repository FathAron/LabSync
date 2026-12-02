import { Platform, type TextStyle, type ViewStyle } from 'react-native';

import {
  CONTENT_MAX_WIDTH,
  colors,
  radius,
  spacing,
} from '../features/student/studentTokens';

export { CONTENT_MAX_WIDTH, colors, radius, spacing };

export const typography = {
  display: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700' as const,
    letterSpacing: -0.4,
    color: colors.text,
  } satisfies TextStyle,
  title: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700' as const,
    letterSpacing: -0.3,
    color: colors.text,
  } satisfies TextStyle,
  sectionTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600' as const,
    letterSpacing: -0.1,
    color: colors.text,
  } satisfies TextStyle,
  cardTitle: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600' as const,
    color: colors.text,
  } satisfies TextStyle,
  body: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400' as const,
    color: colors.textSecondary,
  } satisfies TextStyle,
  bodyStrong: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600' as const,
    color: colors.text,
  } satisfies TextStyle,
  caption: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500' as const,
    color: colors.textMuted,
  } satisfies TextStyle,
  overline: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600' as const,
    letterSpacing: 0.6,
    textTransform: 'uppercase' as const,
    color: colors.textMuted,
  } satisfies TextStyle,
  codeDisplay: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700' as const,
    letterSpacing: 8,
    fontVariant: ['tabular-nums'],
    fontFamily: Platform.select({
      ios: 'Menlo',
      android: 'monospace',
      default: 'monospace',
    }),
    color: colors.primaryDark,
  } satisfies TextStyle,
};

export const shadows = {
  subtle: {
    shadowColor: '#2C2718',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  } satisfies ViewStyle,
  card: {
    shadowColor: '#2C2718',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  } satisfies ViewStyle,
  button: {
    shadowColor: '#2C2718',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  } satisfies ViewStyle,
  modal: {
    shadowColor: '#2C2718',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 8,
  } satisfies ViewStyle,
};

export const theme = {
  colors,
  spacing,
  radius,
  typography,
  shadows,
  contentMaxWidth: CONTENT_MAX_WIDTH,
};
