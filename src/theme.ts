export const colors = {
  background: '#F4F2EC',
  surface: '#FFFFFF',
  surfaceSoft: '#FAF9F5',
  ink: '#10131A',
  inkSoft: '#343B49',
  muted: '#667085',
  faint: '#98A2B3',
  border: '#E6E2D8',
  borderStrong: '#D6D1C4',
  accent: '#C2410C',
  accentSoft: '#FDE8DB',
  accentInk: '#7C2D12',
  success: '#067647',
  successSoft: '#DCF2E6',
  danger: '#B42318',
  dangerSoft: '#FBE4E1',
  warning: '#8A5A00',
  warningSoft: '#FFF0C8',
  blue: '#1D4ED8',
  blueSoft: '#E3EBFF',
  white: '#FFFFFF',
  overlay: 'rgba(16, 19, 26, 0.52)',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
} as const;

export const radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  pill: 999,
} as const;

export const shadow = {
  card: {
    shadowColor: '#10131A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 2,
  },
  floating: {
    shadowColor: '#10131A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 20,
    elevation: 6,
  },
} as const;
