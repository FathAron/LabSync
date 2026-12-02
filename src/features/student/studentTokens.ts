/**
 * LABSYNC 2.0 DESIGN TOKENS
 *
 * Bahasa visual profesional berbasis Deep Navy + Cobalt Accent + Clean Light Surfaces.
 * Dirancang dengan kontras tinggi (WCAG AA+), grid 4/8px, dan warna semantik yang tenang.
 */

export const CONTENT_MAX_WIDTH = 960;

export const colors = {
  // Primary Brand — Deep Navy
  primary: '#0F2744',
  primaryDark: '#091A30',
  primaryPressed: '#173860',
  primarySoft: '#EAF0F8',
  primaryText: '#FFFFFF',

  // Interactive Accent — Cobalt Indigo
  accent: '#2563EB',
  accentDark: '#1D4ED8',
  accentSoft: '#EFF6FF',

  // Vibrant Secondary Accents — Teal & Cyan (Schedule, Maps, Labs & Telemetry)
  teal: '#0D9488',
  tealDark: '#0F766E',
  tealSoft: '#F0FDFA',
  cyan: '#0891B2',
  cyanDark: '#0E7490',
  cyanSoft: '#ECFEFF',

  // Canvas & Surfaces — Light-First
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceSubtle: '#F1F5F9',
  surfaceMuted: '#E2E8F0',

  // Typography Hierarchy
  text: '#0F172A',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  textInverse: '#FFFFFF',

  // Borders & Dividers
  border: '#E2E8F0',
  borderLight: '#E2E8F0',
  borderDark: '#CBD5E1',
  overlay: 'rgba(15, 23, 42, 0.54)',

  // Semantic: Success (ON_TIME / ACTIVE / PAID / APPROVED)
  success: '#059669',
  successDark: '#065F46',
  successSoft: '#ECFDF5',

  // Semantic: Warning (LATE / PENDING)
  warning: '#D97706',
  warningDark: '#92400E',
  warningSoft: '#FFFBEB',

  // Semantic: Danger (REJECTED / UNPAID / FAILED / DESTRUCTIVE)
  danger: '#E11D48',
  dangerDark: '#BE123C',
  dangerSoft: '#FFF1F2',

  // Semantic: Neutral (CLOSED / IDLE)
  neutral: '#64748B',
  neutralDark: '#334155',
  neutralSoft: '#F1F5F9',

  // Legacy Compatibility Aliases (mapped cleanly to LabSync 2.0 Slate/Navy tokens)
  sand: '#F1F5F9',
  mocha: '#1E3A5F',
  mochaDark: '#0F2744',
  sage: '#059669',
  sageDark: '#065F46',
  sageSoft: '#ECFDF5',
  butterCream: '#D97706',
  butterCreamDark: '#92400E',
  butterCreamSoft: '#FFFBEB',
  assistantTag: '#0F2744',
  assistantTagBg: '#EAF0F8',
  assistantTagDark: '#0F2744',
  studentTagBg: '#EFF6FF',
  studentTagDark: '#1D4ED8',
};

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  section: 32,
};

export const radius = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
  full: 999,
};
