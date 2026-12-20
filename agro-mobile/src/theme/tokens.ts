import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * Brote Design System — Dirección C: Botánica & Tinta
 * Editorial orgánico de alto contraste (legible bajo sol directo)
 *
 * 60% Lienzo algodón (#F3F1EB) + papel blanco (#FFFFFF)
 * 30% Tinta negra (#111513) y grafito (#3A403C / #636863)
 * 10% Pino profundo (#1F3A2B) + acento arcilla (#B85D3B)
 */
export const colors = {
  // 10% Brand Accent
  primary: '#1F3A2B',
  primaryDark: '#14271D',
  accent: '#B85D3B',
  accentSoft: '#E0E8E2',
  accentBorder: '#C2D1C6',
  claySoft: '#F4E4DD',
  wheat: '#C79646',
  wheatSoft: '#F7EFE0',

  // 60% Neutral Paper Canvas
  surface: '#F3F1EB',
  surfaceMuted: '#E9E5DC',
  paperArt: '#F7F4EE',
  card: '#FFFFFF',
  border: '#D8D3C8',

  // 30% Ink & Hierarchy
  text: '#111513',
  textSecondary: '#3A403C',
  textMuted: '#636863',
  textInverse: '#F3F1EB',

  // Unit semantics (desaturated editorial tones)
  mlBg: '#E4EEF2',
  mlText: '#1D526B',
  gBg: '#F6ECDC',
  gText: '#8A5618',
  uBg: '#E0E8E2',
  uText: '#1F3A2B',

  // Feedback semantics
  danger: '#A63329',
  dangerBg: '#F9E6E4',
  warning: '#8A5618',
  warningBg: '#F7EFE0',
  success: '#1F3A2B',
  successBg: '#E0E8E2',
  info: '#254C6B',
  infoBg: '#E8F0F5',
} as const;

/** Familias tipográficas reales cargadas con expo-font */
export const fonts = {
  serif: 'InstrumentSerif_400Regular',
  serifItalic: 'InstrumentSerif_400Regular_Italic',
  sans: 'DMSans_400Regular',
  sansMedium: 'DMSans_500Medium',
  sansBold: 'DMSans_700Bold',
  mono: 'JetBrainsMono_500Medium',
  monoBold: 'JetBrainsMono_600SemiBold',
} as const;

/** Grilla de 8 puntos (base 4 para detalles finos) */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  section: 48,
} as const;

export const radii = {
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
} as const;

export const shadows: Record<'card' | 'floating' | 'hero', ViewStyle> = {
  card: Platform.select({
    web: {
      boxShadow: '0 1px 3px rgba(17, 21, 19, 0.04)',
    } as ViewStyle,
    default: {
      shadowColor: '#111513',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 4,
      elevation: 1,
    },
  }) as ViewStyle,
  hero: Platform.select({
    web: {
      boxShadow: '0 8px 24px rgba(17, 21, 19, 0.14)',
    } as ViewStyle,
    default: {
      shadowColor: '#111513',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.16,
      shadowRadius: 14,
      elevation: 4,
    },
  }) as ViewStyle,
  floating: Platform.select({
    web: {
      boxShadow: '0 10px 26px rgba(17, 21, 19, 0.24)',
    } as ViewStyle,
    default: {
      shadowColor: '#111513',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.24,
      shadowRadius: 14,
      elevation: 7,
    },
  }) as ViewStyle,
};

export const tabularNums: TextStyle = {
  fontFamily: fonts.monoBold,
  fontVariant: ['tabular-nums'],
};

export type ProjectTypeKey = 'siembra' | 'lote' | 'invernadero' | 'proyecto' | 'otro';

export const PROJECT_TYPE_META: Record<
  ProjectTypeKey,
  { icon: 'leaf-outline' | 'map-outline' | 'home-outline' | 'briefcase-outline' | 'layers-outline'; bg: string; color: string; label: string }
> = {
  siembra: { icon: 'leaf-outline', bg: '#E0E8E2', color: '#1F3A2B', label: 'Siembra' },
  lote: { icon: 'map-outline', bg: '#F4E4DD', color: '#B85D3B', label: 'Lote / Finca' },
  invernadero: { icon: 'home-outline', bg: '#E4EEF2', color: '#1D526B', label: 'Invernadero' },
  proyecto: { icon: 'briefcase-outline', bg: '#F7EFE0', color: '#8A5618', label: 'Proyecto' },
  otro: { icon: 'layers-outline', bg: '#E9E5DC', color: '#3A403C', label: 'Otro' },
};

export const CATEGORY_META: Record<string, { color: string; bg: string; label: string }> = {
  herbicida: { color: '#1F3A2B', bg: '#E0E8E2', label: 'Herbicida' },
  fungicida: { color: '#1D526B', bg: '#E4EEF2', label: 'Fungicida' },
  insecticida: { color: '#B85D3B', bg: '#F4E4DD', label: 'Insecticida' },
  fertilizante: { color: '#2F5D50', bg: '#E1ECE8', label: 'Foliar' },
  coadyuvante: { color: '#4B5563', bg: '#E9ECEF', label: 'Fijador' },
  metalosato: { color: '#5E4B6B', bg: '#EDE9F0', label: 'Metalosato' },
  nematicida: { color: '#8A5618', bg: '#F7EFE0', label: 'Nematicida' },
  biologico: { color: '#2D4A36', bg: '#E2EBE4', label: 'Biológico' },
  plantula: { color: '#5A6B2C', bg: '#ECEFE3', label: 'Plántula' },
  otros_gastos: { color: '#545956', bg: '#E9E5DC', label: 'Otros gastos' },
  otro: { color: '#545956', bg: '#E9E5DC', label: 'Otro' },
};

export function getProjectMeta(type?: string | null) {
  if (type && type in PROJECT_TYPE_META) {
    return PROJECT_TYPE_META[type as ProjectTypeKey];
  }
  return PROJECT_TYPE_META.siembra;
}

export function getCategoryMeta(category?: string | null) {
  if (category && category in CATEGORY_META) {
    return CATEGORY_META[category];
  }
  return CATEGORY_META.otro;
}
