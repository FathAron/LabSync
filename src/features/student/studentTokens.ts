/**
 * LABSYNC DESIGN TOKENS
 *
 * Palet Warm Editorial: Beige + Hijau Sage + Watermelon Pink dengan teks Deep Mocha.
 * Menjaga identitas warna asli LabSync serta kompatibilitas seluruh alias semantik modern.
 */

export const CONTENT_MAX_WIDTH = 960;

export const colors = {
  // Brand Primary — Watermelon Pink
  primary: '#FC75B4',
  primaryDark: '#D94C8F',
  primaryPressed: '#EA5E9F',
  primarySoft: '#FDE7F1',
  primaryMuted: '#F8CCD4',
  primaryText: '#2C2718', // Deep Mocha agar kontras tajam di atas tombol Pink

  // Interactive Accent — Hijau Sage Kontras Tinggi
  accent: '#45734C',
  accentDark: '#2C4A32',
  accentSoft: '#EBF3EC',

  // Secondary Accents — Harmoni Hijau Sage (Schedule, Maps, Labs & Telemetry)
  teal: '#4E7A55',
  tealDark: '#2C4A32',
  tealSoft: '#EBF3EC',
  cyan: '#6E8F74',
  cyanDark: '#3A5A40',
  cyanSoft: '#EAF2EC',

  // Core Warm & Natural Tones (Beige, Cream, Sage, Mocha, Soft Pink)
  mocha: '#474329',
  mochaDark: '#2C2718',
  mochaLight: '#6B6547',
  mochaSoft: '#EDE9DE',
  sand: '#F0E5D6',
  warmBeige: '#F3E2C6',
  butterCream: '#FBDFA2',
  butterCreamDark: '#8C6514',
  butterCreamSoft: '#FEF8EC',
  sage: '#8EB694',
  sageDark: '#45734C',
  sageSoft: '#EBF3EC',
  softPink: '#F8CCD4',
  dustyPink: '#FA9DA6',

  // Canvas & Surfaces — Warm Beige
  background: '#F5EFEB',
  surface: '#FFFDF9',
  surfaceSubtle: '#FAF5ED',
  surfaceMuted: '#F0E5D6',

  // Typography Hierarchy — Deep Mocha
  text: '#2C2718',
  textPrimary: '#2C2718',
  textSecondary: '#655E4A',
  textMuted: '#7E7764',
  textInverse: '#FFFDF9',
  textLight: '#FFFDF9',

  // Borders & Dividers
  border: '#E3D8C6',
  borderLight: '#EFE7DA',
  borderStrong: '#C8BBA4',
  borderDark: '#C8BBA4',
  overlay: 'rgba(44, 39, 24, 0.45)',

  // Semantic: Success (ON_TIME / ACTIVE / PAID / APPROVED)
  success: '#4E7A55',
  successDark: '#2C4A32',
  successSoft: '#EBF3EC',

  // Semantic: Warning (LATE / PENDING)
  warning: '#D98A1E',
  warningDark: '#8C5708',
  warningSoft: '#FEF5E7',

  // Semantic: Danger (REJECTED / UNPAID / FAILED / DESTRUCTIVE)
  danger: '#DC3545',
  dangerDark: '#A71D2A',
  dangerSoft: '#FCE8E8',

  // Semantic: Neutral (CLOSED / IDLE)
  neutral: '#7B7462',
  neutralDark: '#4A4535',
  neutralSoft: '#EDE8DF',

  // Role Tags
  assistantTag: '#6E8F74',
  assistantTagBg: '#EAF2EC',
  assistantTagDark: '#3A5A40',
  studentTag: '#D94C8F',
  studentTagBg: '#FDE7F1',
  studentTagDark: '#A32962',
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
