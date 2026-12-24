import {
  AppearanceConfig,
  AutoThemeStrategy,
  BlueOceanConfig,
  CustomThemeDefinition,
  PresetThemeId,
  ThemeBorderRadius,
  ThemeCardStyle,
  ThemeId,
  ThemeLibraryBackdrop,
  ThemePlayerStyle,
  ThemeFontProfile,
} from '../types/media';
import type { MobileSurfacePalette } from './mobileMusicData';

export interface PresetThemeMeta {
  id: PresetThemeId;
  name: string;
  subtitle: string;
  quote: string;
  badge: string;
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentDeep: string;
  accentBright: string;
  sliderTrack: string;
  bannerImage?: string;
}

export const BLUE_OCEAN_ASSETS = {
  'hollow-purple': '/assets/blue-ocean-hollow-purple.svg',
  lightning: '/assets/blue-ocean-lightning.svg',
} as const;

export const DEFAULT_BLUE_OCEAN_CONFIG: BlueOceanConfig = {
  showArtwork: true,
  artworkVariant: 'hollow-purple',
  predominance: 'blue',
  effectIntensity: 75,
  brightness: 100,
  animationsEnabled: true,
};

export const DEFAULT_APPEARANCE_CONFIG: AppearanceConfig = {
  glowIntensity: 62,
  useGradients: true,
  glassOpacity: 88,
  borderRadius: 'rounded',
  cardStyle: 'bordered',
  playerStyle: 'modern',
  libraryBackdrop: 'gradient',
  fontProfile: 'editorial',
  fontScale: 1,
};

export const PRESET_THEMES: PresetThemeMeta[] = [
  {
    id: 'dark-romance',
    name: 'Dark Romance',
    subtitle: 'Obsidiana noturna, veludo & carmesim',
    quote: '“A música também é uma forma de liberdade.”',
    badge: 'Padrão',
    isDark: true,
    bg: '#0A090B',
    surface: '#141215',
    surfaceElevated: '#1D1619',
    surfaceMuted: '#100E11',
    text: '#ECE5E5',
    textSecondary: '#B2A3A5',
    textMuted: '#847577',
    accent: '#B00020',
    accentDeep: '#680012',
    accentBright: '#FF2E4C',
    sliderTrack: '#2E1B20',
    bannerImage: '/src/assets/images/banner_dark_romance_1797033265773.jpg',
  },
  {
    id: 'johan-liebert',
    name: 'Johan Liebert',
    subtitle: 'Editorial claro, marfim & ouro antigo',
    quote: '“O verdadeiro poder está na quietude.”',
    badge: 'Editorial Claro',
    isDark: false,
    bg: '#EAE5DA',
    surface: '#F6F3EC',
    surfaceElevated: '#FCFBF7',
    surfaceMuted: '#E3DDD0',
    text: '#171614',
    textSecondary: '#5C574F',
    textMuted: '#787268',
    accent: '#A89570',
    accentDeep: '#7C6945',
    accentBright: '#7A653E',
    sliderTrack: '#D6CEBE',
    bannerImage: '/src/assets/images/banner_johan_liebert_1797033264851.jpg',
  },
  {
    id: 'blue-oceano',
    name: 'BLUE — OCEANO',
    subtitle: 'Energia cobalto & roxo vazio · Gojo Satoru',
    quote: '“Entre o infinito azul e o vazio púrpura, só resta o som.”',
    badge: 'Edição Especial',
    isDark: true,
    bg: '#060917',
    surface: '#0B1226',
    surfaceElevated: '#111A36',
    surfaceMuted: '#080D1D',
    text: '#EDF5FF',
    textSecondary: '#A8C4E5',
    textMuted: '#6D8DB5',
    accent: '#075B9A',
    accentDeep: '#071A3D',
    accentBright: '#28A9FF',
    sliderTrack: '#16264B',
    bannerImage: BLUE_OCEAN_ASSETS['hollow-purple'],
  },
  {
    id: 'midnight-black',
    name: 'Midnight Black',
    subtitle: 'Preto AMOLED puro & contraste cirúrgico',
    quote: '“Silêncio absoluto entre cada nota.”',
    badge: 'AMOLED',
    isDark: true,
    bg: '#000000',
    surface: '#0B0B0D',
    surfaceElevated: '#141418',
    surfaceMuted: '#070709',
    text: '#F4F4F5',
    textSecondary: '#A1A1AA',
    textMuted: '#71717A',
    accent: '#E11D48',
    accentDeep: '#881337',
    accentBright: '#FB7185',
    sliderTrack: '#27272A',
  },
  {
    id: 'crimson-neon',
    name: 'Crimson Neon',
    subtitle: 'Preto profundo & pulso neon escarlate',
    quote: '“Alta voltagem em cada frequência.”',
    badge: 'Neon',
    isDark: true,
    bg: '#070406',
    surface: '#12090D',
    surfaceElevated: '#1D0E14',
    surfaceMuted: '#0D0609',
    text: '#FFF1F2',
    textSecondary: '#D6A9B0',
    textMuted: '#996D75',
    accent: '#D50032',
    accentDeep: '#7A001D',
    accentBright: '#FF1744',
    sliderTrack: '#36131D',
  },
  {
    id: 'obsidian',
    name: 'Obsidian',
    subtitle: 'Grafite executivo & índigo técnico',
    quote: '“Precisão de estúdio em cada detalhe.”',
    badge: 'Estúdio',
    isDark: true,
    bg: '#0C0F14',
    surface: '#141922',
    surfaceElevated: '#1C2330',
    surfaceMuted: '#10141C',
    text: '#E2E8F0',
    textSecondary: '#94A3B8',
    textMuted: '#64748B',
    accent: '#4F46E5',
    accentDeep: '#312E81',
    accentBright: '#818CF8',
    sliderTrack: '#262F42',
  },
  {
    id: 'purple-night',
    name: 'Purple Night',
    subtitle: 'Púrpura noturna & violeta atmosférico',
    quote: '“Reverberações sob o céu violeta.”',
    badge: 'Atmosférico',
    isDark: true,
    bg: '#0B0714',
    surface: '#150E24',
    surfaceElevated: '#1F1534',
    surfaceMuted: '#100A1B',
    text: '#F3E8FF',
    textSecondary: '#C4B5FD',
    textMuted: '#8B74BD',
    accent: '#7E22CE',
    accentDeep: '#4C1D95',
    accentBright: '#A855F7',
    sliderTrack: '#2E1B4E',
  },
  {
    id: 'ocean-blue',
    name: 'Ocean Blue',
    subtitle: 'Marinho profundo & ciano cristalino',
    quote: '“Ondas limpas e horizonte amplo.”',
    badge: 'Oceânico',
    isDark: true,
    bg: '#040E17',
    surface: '#091928',
    surfaceElevated: '#0F2438',
    surfaceMuted: '#071420',
    text: '#E0F2FE',
    textSecondary: '#7DD3FC',
    textMuted: '#4E8EB3',
    accent: '#0284C7',
    accentDeep: '#075985',
    accentBright: '#38BDF8',
    sliderTrack: '#15344E',
  },
  {
    id: 'emerald',
    name: 'Emerald',
    subtitle: 'Floresta escura & esmeralda luminosa',
    quote: '“Pureza acústica e fôlego natural.”',
    badge: 'Orgânico',
    isDark: true,
    bg: '#04110C',
    surface: '#081C15',
    surfaceElevated: '#0F2920',
    surfaceMuted: '#061610',
    text: '#ECFDF5',
    textSecondary: '#86EFAC',
    textMuted: '#539B74',
    accent: '#059669',
    accentDeep: '#065F46',
    accentBright: '#10B981',
    sliderTrack: '#153A2C',
  },
  {
    id: 'rose-gold',
    name: 'Rose Gold',
    subtitle: 'Cacau escuro & ouro rosé refinado',
    quote: '“Calor analógico com acabamento nobre.”',
    badge: 'Nobre',
    isDark: true,
    bg: '#120D0E',
    surface: '#1B1415',
    surfaceElevated: '#251C1E',
    surfaceMuted: '#161011',
    text: '#F5EAE8',
    textSecondary: '#D4B7B2',
    textMuted: '#997C77',
    accent: '#B76E79',
    accentDeep: '#7A424B',
    accentBright: '#E0A387',
    sliderTrack: '#362628',
  },
  {
    id: 'ivory-light',
    name: 'Ivory Light',
    subtitle: 'Claro luminoso, linho & bronze quente',
    quote: '“Clareza diurna para organizar sua coleção.”',
    badge: 'Claro',
    isDark: false,
    bg: '#F7F5F0',
    surface: '#FFFFFF',
    surfaceElevated: '#FBF9F5',
    surfaceMuted: '#ECE8DF',
    text: '#1C1917',
    textSecondary: '#57534E',
    textMuted: '#78716C',
    accent: '#8B6F47',
    accentDeep: '#5C482C',
    accentBright: '#6D5432',
    sliderTrack: '#DDD6C7',
  },
  {
    id: 'aurora',
    name: 'Aurora',
    subtitle: 'Boreal ártico, ciano polar & índigo noturno',
    quote: '“Brilho boreal sobre frequências cristalinas.”',
    badge: 'Boreal',
    isDark: true,
    bg: '#060D12',
    surface: '#0C1720',
    surfaceElevated: '#13222E',
    surfaceMuted: '#091219',
    text: '#EBF8FF',
    textSecondary: '#93C5FD',
    textMuted: '#5B8EA8',
    accent: '#0E7490',
    accentDeep: '#083344',
    accentBright: '#38BDF8',
    sliderTrack: '#163242',
  },
  {
    id: 'dune',
    name: 'Dune',
    subtitle: 'Areia noturna, âmbar solar & cobre quente',
    quote: '“Horizontes quentes para longas sessões.”',
    badge: 'Deserto',
    isDark: true,
    bg: '#110D08',
    surface: '#1C150D',
    surfaceElevated: '#281E13',
    surfaceMuted: '#16100A',
    text: '#FAF2E6',
    textSecondary: '#E7C89E',
    textMuted: '#A88961',
    accent: '#B45309',
    accentDeep: '#6B2F06',
    accentBright: '#F59E0B',
    sliderTrack: '#362717',
  },
  {
    id: 'floresta',
    name: 'Floresta',
    subtitle: 'Musgo profundo, folha viva & jade sereno',
    quote: '“Acústica orgânica sob a copa silenciosa.”',
    badge: 'Natural',
    isDark: true,
    bg: '#080F0A',
    surface: '#101B14',
    surfaceElevated: '#17271D',
    surfaceMuted: '#0C150F',
    text: '#EDF7F0',
    textSecondary: '#A7DFB9',
    textMuted: '#639C77',
    accent: '#15803D',
    accentDeep: '#0B4622',
    accentBright: '#4ADE80',
    sliderTrack: '#1C3525',
  },
  {
    id: 'cassette-1984',
    name: 'Cassette 1984',
    subtitle: 'Grafite analógico, tangerina & fita magnética',
    quote: '“Calor de fita K7 e neon retrô dos anos 80.”',
    badge: 'Retrô 84',
    isDark: true,
    bg: '#120E14',
    surface: '#1C161F',
    surfaceElevated: '#271E2B',
    surfaceMuted: '#17121A',
    text: '#FFF4ED',
    textSecondary: '#FDBA74',
    textMuted: '#A77E73',
    accent: '#C2410C',
    accentDeep: '#7C2D12',
    accentBright: '#FB923C',
    sliderTrack: '#38293D',
  },
];

export const PRESET_THEME_MAP: Record<string, PresetThemeMeta> = Object.fromEntries(
  PRESET_THEMES.map((t) => [t.id, t])
);

const HEX_RE = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;

export function normalizeHex(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!HEX_RE.test(trimmed)) return fallback;
  if (trimmed.length === 4) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return trimmed.toUpperCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHex(hex, '#000000').slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${Number(clamped.toFixed(3))})`;
}

export function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  const r = Math.round(a.r + (b.r - a.r) * t);
  const g = Math.round(a.g + (b.g - a.g) * t);
  const bl = Math.round(a.b + (b.b - a.b) * t);
  return `#${[r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const bright = Math.max(lumA, lumB);
  const dark = Math.min(lumA, lumB);
  return (bright + 0.05) / (dark + 0.05);
}

export function pickAccessibleButtonText(bgHex: string): '#FFFFFF' | '#171614' {
  const whiteContrast = getContrastRatio(bgHex, '#FFFFFF');
  const darkContrast = getContrastRatio(bgHex, '#171614');
  return whiteContrast >= darkContrast ? '#FFFFFF' : '#171614';
}

export function isPresetThemeId(id: string): id is PresetThemeId {
  return Boolean(PRESET_THEME_MAP[id]);
}

export function resolveAutoThemeId(
  systemPrefersDark: boolean,
  strategy: AutoThemeStrategy = 'system',
  hour: number = new Date().getHours()
): PresetThemeId {
  if (strategy === 'schedule') {
    const isNight = hour >= 18 || hour < 6;
    return isNight ? 'dark-romance' : 'johan-liebert';
  }
  return systemPrefersDark ? 'dark-romance' : 'johan-liebert';
}

export interface ResolvedThemeResult {
  themeId: ThemeId;
  resolvedPresetId?: PresetThemeId;
  name: string;
  subtitle: string;
  quote: string;
  isDark: boolean;
  isCustom: boolean;
  isAuto: boolean;
  metaThemeColor: string;
  bannerImage?: string;
  blueOceanActive: boolean;
  blueOceanArtworkUrl?: string;
  blueOceanConfig: BlueOceanConfig;
  appearance: AppearanceConfig;
  cssVars: Record<string, string>;
  mobilePalette: MobileSurfacePalette;
}

function getRadiusTokens(borderRadius: ThemeBorderRadius): { sm: string; md: string; lg: string } {
  if (borderRadius === 'sharp') {
    return { sm: '0.2rem', md: '0.32rem', lg: '0.45rem' };
  }
  if (borderRadius === 'pill') {
    return { sm: '0.75rem', md: '1.15rem', lg: '1.5rem' };
  }
  return { sm: '0.5rem', md: '0.75rem', lg: '1rem' };
}

export function resolveThemeTokens(
  themeId: ThemeId,
  appearanceInput?: Partial<AppearanceConfig>,
  customThemes: CustomThemeDefinition[] = [],
  blueOceanInput?: Partial<BlueOceanConfig>,
  density: 'compact' | 'comfortable' = 'comfortable',
  animationsEnabled = true,
  autoOptions?: { systemPrefersDark?: boolean; autoStrategy?: AutoThemeStrategy; hour?: number }
): ResolvedThemeResult {
  const isAuto = themeId === 'auto';
  const effectiveThemeId = isAuto
    ? resolveAutoThemeId(
        autoOptions?.systemPrefersDark ?? true,
        autoOptions?.autoStrategy ?? 'system',
        autoOptions?.hour
      )
    : themeId;

  const custom = isAuto ? undefined : customThemes.find((t) => t.id === effectiveThemeId);
  const preset = PRESET_THEME_MAP[effectiveThemeId] ?? PRESET_THEME_MAP['dark-romance'];
  const blueOceanConfig: BlueOceanConfig = {
    ...DEFAULT_BLUE_OCEAN_CONFIG,
    ...(blueOceanInput ?? {}),
  };

  const mergedAppearance: AppearanceConfig = {
    ...DEFAULT_APPEARANCE_CONFIG,
    ...(custom?.appearance ?? {}),
    ...(appearanceInput ?? {}),
  };

  const blueOceanActive = !custom && effectiveThemeId === 'blue-oceano';

  let bg = custom ? normalizeHex(custom.bg, '#0A090B') : preset.bg;
  let surface = custom ? normalizeHex(custom.surface, '#141215') : preset.surface;
  let surfaceElevated = custom ? normalizeHex(custom.surfaceElevated, '#1D1619') : preset.surfaceElevated;
  let surfaceMuted = custom
    ? mixHex(bg, surface, 0.5)
    : preset.surfaceMuted;
  let accent = custom ? normalizeHex(custom.accent, '#B00020') : preset.accent;
  let accentBright = custom ? normalizeHex(custom.accentBright, accent) : preset.accentBright;
  let accentDeep = custom ? normalizeHex(custom.accentDeep, mixHex(accent, '#000000', 0.45)) : preset.accentDeep;
  let isDark = custom ? custom.baseMode === 'dark' : preset.isDark;
  let sliderTrack = custom ? mixHex(surfaceElevated, accent, 0.22) : preset.sliderTrack;

  if (blueOceanActive) {
    if (blueOceanConfig.predominance === 'purple') {
      bg = '#080A18';
      surface = '#11172B';
      surfaceElevated = '#181F3A';
      surfaceMuted = '#0B0F1F';
      accent = blueOceanConfig.customAccent
        ? normalizeHex(blueOceanConfig.customAccent, '#7046D9')
        : '#7046D9';
      accentBright = '#A855F7';
      accentDeep = '#071A3D';
      sliderTrack = '#251D4A';
    } else {
      bg = '#060917';
      surface = '#0B1226';
      surfaceElevated = '#111A36';
      surfaceMuted = '#080D1D';
      accent = blueOceanConfig.customAccent
        ? normalizeHex(blueOceanConfig.customAccent, '#075B9A')
        : '#075B9A';
      accentBright = '#28A9FF';
      accentDeep = '#071A3D';
      sliderTrack = '#152A4E';
    }
  }

  // Apply explicit custom appearance overrides if set
  if (mergedAppearance.primaryOverride) {
    bg = normalizeHex(mergedAppearance.primaryOverride, bg);
    isDark = getRelativeLuminance(bg) < 0.38;
  }
  if (mergedAppearance.secondaryOverride) {
    surface = normalizeHex(mergedAppearance.secondaryOverride, surface);
    surfaceElevated = isDark
      ? mixHex(surface, '#FFFFFF', 0.06)
      : mixHex(surface, '#FFFFFF', 0.35);
    surfaceMuted = isDark
      ? mixHex(bg, surface, 0.45)
      : mixHex(bg, surface, 0.65);
  }
  if (mergedAppearance.accentOverride) {
    accent = normalizeHex(mergedAppearance.accentOverride, accent);
    accentBright = isDark ? mixHex(accent, '#FFFFFF', 0.24) : mixHex(accent, '#000000', 0.18);
    accentDeep = mixHex(accent, '#000000', 0.38);
  }

  // Ensure accessible primary/secondary/muted foreground text against resolved bg/surface
  let text = custom?.text
    ? normalizeHex(custom.text, isDark ? '#F1F5F9' : '#171614')
    : preset.text;
  if (getContrastRatio(text, bg) < 4.5 || getContrastRatio(text, surface) < 4.5) {
    text = isDark ? '#F2F4F8' : '#171614';
  }
  const textSecondary = isDark
    ? mixHex(text, bg, 0.30)
    : mixHex(text, bg, 0.28);
  const textMuted = isDark
    ? mixHex(text, bg, 0.48)
    : mixHex(text, bg, 0.44);

  const accentBtnText = pickAccessibleButtonText(accent);
  const accentContrast = pickAccessibleButtonText(accentBright);
  const glassRatio = Math.max(0.6, Math.min(0.98, mergedAppearance.glassOpacity / 100));
  const glowRatio = Math.max(
    0,
    Math.min(1, (blueOceanActive ? blueOceanConfig.effectIntensity : mergedAppearance.glowIntensity) / 100)
  );
  const radius = getRadiusTokens(mergedAppearance.borderRadius);

  const ambientGradient = !mergedAppearance.useGradients || mergedAppearance.libraryBackdrop === 'solid'
    ? 'none'
    : blueOceanActive
    ? blueOceanConfig.predominance === 'purple'
      ? `radial-gradient(ellipse 80% 48% at 50% -8%, ${hexToRgba('#7046D9', 0.14 + glowRatio * 0.22)}, transparent 70%), radial-gradient(ellipse 60% 40% at 88% 12%, ${hexToRgba('#075B9A', 0.12 + glowRatio * 0.14)}, transparent 65%)`
      : `radial-gradient(ellipse 80% 48% at 50% -8%, ${hexToRgba('#28A9FF', 0.14 + glowRatio * 0.20)}, transparent 70%), radial-gradient(ellipse 60% 40% at 88% 12%, ${hexToRgba('#7046D9', 0.10 + glowRatio * 0.14)}, transparent 65%)`
    : `radial-gradient(ellipse 80% 45% at 50% -10%, ${hexToRgba(accentBright, 0.08 + glowRatio * 0.16)}, transparent 70%)`;

  const cardBg =
    mergedAppearance.cardStyle === 'glass'
      ? hexToRgba(surface, Math.max(0.62, glassRatio - 0.12))
      : mergedAppearance.cardStyle === 'elevated'
      ? surfaceElevated
      : surface;

  const cardShadow =
    mergedAppearance.cardStyle === 'elevated'
      ? isDark
        ? `0 16px 38px rgba(0, 0, 0, 0.62), 0 0 ${Math.round(glowRatio * 24)}px ${hexToRgba(accentBright, glowRatio * 0.18)}`
        : '0 12px 28px rgba(23, 22, 20, 0.11)'
      : isDark
      ? `0 4px 14px rgba(0, 0, 0, 0.38)`
      : '0 3px 12px rgba(23, 22, 20, 0.06)';

  const borderColor = hexToRgba(accent, isDark ? 0.34 : 0.4);
  const borderSubtle = isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(23, 22, 20, 0.10)';
  const accentSoft = hexToRgba(accent, isDark ? 0.17 : 0.16);
  const effectiveAnimations = animationsEnabled && (!blueOceanActive || blueOceanConfig.animationsEnabled);

  const fontProfile: ThemeFontProfile = mergedAppearance.fontProfile || 'editorial';
  const fontScale = Math.max(0.9, Math.min(1.15, mergedAppearance.fontScale ?? 1));
  const resolvedFontDisplay =
    fontProfile === 'modern'
      ? "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
      : fontProfile === 'technical'
      ? "'JetBrains Mono', ui-monospace, monospace"
      : "'Cormorant Garamond', Georgia, serif";
  const resolvedFontSans =
    fontProfile === 'technical'
      ? "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
      : "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";

  const cssVars: Record<string, string> = {
    '--font-display': resolvedFontDisplay,
    '--font-sans': resolvedFontSans,
    '--nm-font-scale': String(fontScale),
    '--nm-bg': bg,
    '--nm-bg-ambient': ambientGradient,
    '--nm-surface': surface,
    '--nm-surface-elevated': surfaceElevated,
    '--nm-surface-muted': surfaceMuted,
    '--nm-card-bg': cardBg,
    '--nm-glass': hexToRgba(surface, glassRatio),
    '--nm-border': borderColor,
    '--nm-border-subtle': borderSubtle,
    '--nm-text': text,
    '--nm-text-secondary': textSecondary,
    '--nm-text-muted': textMuted,
    '--nm-accent': accent,
    '--nm-accent-deep': accentDeep,
    '--nm-accent-bright': accentBright,
    '--nm-accent-soft': accentSoft,
    '--nm-accent-contrast': accentContrast,
    '--nm-accent-btn-text': accentBtnText,
    '--nm-slider-track': sliderTrack,
    '--nm-shadow-sm': cardShadow,
    '--nm-shadow': isDark
      ? `0 18px 44px rgba(0, 0, 0, 0.68), 0 0 ${Math.round(glowRatio * 28)}px ${hexToRgba(accentBright, glowRatio * 0.2)}`
      : '0 14px 36px rgba(23, 22, 20, 0.10)',
    '--nm-glow': `0 0 ${Math.round(10 + glowRatio * 24)}px ${hexToRgba(accentBright, glowRatio * 0.42)}`,
    '--nm-radius-sm': radius.sm,
    '--nm-radius-md': radius.md,
    '--nm-radius-lg': radius.lg,
    '--nm-density-pad': density === 'compact' ? '0.65rem' : '1rem',
    '--nm-success': isDark ? '#34D399' : '#15803D',
    '--nm-success-bg': isDark ? 'rgba(16, 185, 129, 0.14)' : 'rgba(22, 163, 74, 0.12)',
    '--nm-warning': isDark ? '#FBBF24' : '#B45309',
    '--nm-warning-bg': isDark ? 'rgba(245, 158, 11, 0.14)' : 'rgba(217, 119, 6, 0.12)',
    '--nm-error': isDark ? '#FB7185' : '#B91C1C',
    '--nm-error-bg': isDark ? 'rgba(225, 29, 72, 0.16)' : 'rgba(220, 38, 38, 0.12)',
  };

  const blueOceanArtworkUrl =
    blueOceanActive && blueOceanConfig.showArtwork
      ? BLUE_OCEAN_ASSETS[blueOceanConfig.artworkVariant]
      : undefined;

  const mobilePalette: MobileSurfacePalette = {
    bg: isDark && preset.id === 'midnight-black' ? '#000000' : bg,
    surface,
    surfaceElevated,
    surfaceMuted,
    glass: hexToRgba(bg, Math.max(0.86, glassRatio)),
    borderSubtle,
    borderAccent: hexToRgba(accentBright, 0.45),
    text,
    textSecondary,
    textMuted,
    accent: isDark ? accentBright : accent,
    accentSoft,
    accentTextOnPrimary: pickAccessibleButtonText(isDark ? accentBright : accent),
    primaryButtonBg: isDark ? '#FFFFFF' : '#171614',
    primaryButtonText: isDark ? '#09090B' : '#FCFBF7',
  };

  return {
    themeId,
    resolvedPresetId: custom ? undefined : preset.id,
    name: isAuto ? `Auto · ${preset.name}` : custom ? custom.name : preset.name,
    subtitle: isAuto
      ? autoOptions?.autoStrategy === 'schedule'
        ? `Alternância por horário (${preset.isDark ? 'Noturno' : 'Diurno'})`
        : `Sincronizado ao sistema (${preset.isDark ? 'Escuro' : 'Claro'})`
      : custom
      ? custom.description || 'Tema personalizado do usuário'
      : preset.subtitle,
    quote: custom
      ? '“Sua paleta pessoal, feita sob medida para sua coleção.”'
      : preset.quote,
    isDark,
    isCustom: Boolean(custom),
    isAuto,
    metaThemeColor: isDark ? bg : surface,
    bannerImage: blueOceanActive ? blueOceanArtworkUrl : custom ? undefined : preset.bannerImage,
    blueOceanActive,
    blueOceanArtworkUrl,
    blueOceanConfig,
    appearance: mergedAppearance,
    cssVars,
    mobilePalette,
  };
}

export function applyResolvedThemeToDocument(
  resolved: ResolvedThemeResult,
  options?: { cardStyle?: ThemeCardStyle; playerStyle?: ThemePlayerStyle; backdrop?: ThemeLibraryBackdrop; animationsEnabled?: boolean }
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', resolved.themeId);
  root.setAttribute('data-card-style', options?.cardStyle ?? resolved.appearance.cardStyle);
  root.setAttribute('data-player-style', options?.playerStyle ?? resolved.appearance.playerStyle);
  root.setAttribute('data-backdrop', options?.backdrop ?? resolved.appearance.libraryBackdrop);
  const animations = options?.animationsEnabled ?? true;
  root.setAttribute('data-animations', animations && (!resolved.blueOceanActive || resolved.blueOceanConfig.animationsEnabled) ? 'true' : 'false');
  root.classList.toggle('dark', resolved.isDark);

  for (const [key, value] of Object.entries(resolved.cssVars)) {
    root.style.setProperty(key, value);
  }

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', resolved.metaThemeColor);
  }
}

export function validateCustomThemeImport(rawJson: string): {
  valid: boolean;
  themes: CustomThemeDefinition[];
  reason?: string;
} {
  try {
    const parsed = JSON.parse(rawJson);
    const list: unknown[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.themes)
      ? parsed.themes
      : parsed && typeof parsed === 'object'
      ? [parsed]
      : [];

    if (list.length === 0) {
      return { valid: false, themes: [], reason: 'Nenhum tema válido encontrado no arquivo JSON.' };
    }

    const now = Date.now();
    const validThemes: CustomThemeDefinition[] = [];
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
      if (!name) continue;
      const baseMode = obj.baseMode === 'light' ? 'light' : 'dark';
      const bg = normalizeHex(typeof obj.bg === 'string' ? obj.bg : undefined, baseMode === 'light' ? '#F5F2EB' : '#0B0B10');
      const surface = normalizeHex(typeof obj.surface === 'string' ? obj.surface : undefined, baseMode === 'light' ? '#FFFFFF' : '#14141C');
      const surfaceElevated = normalizeHex(
        typeof obj.surfaceElevated === 'string' ? obj.surfaceElevated : undefined,
        baseMode === 'light' ? '#ECE8DF' : '#1D1D28'
      );
      const accent = normalizeHex(typeof obj.accent === 'string' ? obj.accent : undefined, '#075B9A');
      const accentBright = normalizeHex(
        typeof obj.accentBright === 'string' ? obj.accentBright : undefined,
        baseMode === 'light' ? mixHex(accent, '#000000', 0.15) : mixHex(accent, '#FFFFFF', 0.25)
      );
      const accentDeep = normalizeHex(
        typeof obj.accentDeep === 'string' ? obj.accentDeep : undefined,
        mixHex(accent, '#000000', 0.4)
      );

      validThemes.push({
        id:
          typeof obj.id === 'string' && obj.id.startsWith('custom-')
            ? obj.id
            : `custom-${now}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        description: typeof obj.description === 'string' ? obj.description.slice(0, 120) : undefined,
        baseMode,
        bg,
        surface,
        surfaceElevated,
        accent,
        accentBright,
        accentDeep,
        text: typeof obj.text === 'string' && HEX_RE.test(obj.text.trim()) ? obj.text.trim().toUpperCase() : undefined,
        appearance:
          obj.appearance && typeof obj.appearance === 'object'
            ? (obj.appearance as Partial<AppearanceConfig>)
            : undefined,
        createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : now,
        updatedAt: now,
      });
    }

    if (validThemes.length === 0) {
      return { valid: false, themes: [], reason: 'Campos obrigatórios de tema (nome e cores hex) ausentes.' };
    }
    return { valid: true, themes: validThemes };
  } catch {
    return { valid: false, themes: [], reason: 'JSON inválido ao importar tema.' };
  }
}

export function encodeThemeShareCode(theme: CustomThemeDefinition): string {
  const payload = {
    v: 1,
    n: theme.name.slice(0, 60),
    m: theme.baseMode,
    bg: normalizeHex(theme.bg, '#0A090B'),
    s: normalizeHex(theme.surface, '#141215'),
    se: normalizeHex(theme.surfaceElevated, '#1D1619'),
    a: normalizeHex(theme.accent, '#B00020'),
    ab: normalizeHex(theme.accentBright, '#FF2E4C'),
    ad: normalizeHex(theme.accentDeep, '#680012'),
    t: theme.text ? normalizeHex(theme.text, '#ECE5E5') : undefined,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  const b64url = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `nxtheme:${b64url}`;
}

export function decodeThemeShareCode(rawCode: string): CustomThemeDefinition | null {
  const trimmed = rawCode.trim();
  if (!trimmed.startsWith('nxtheme:')) return null;
  const body = trimmed.slice('nxtheme:'.length).replace(/-/g, '+').replace(/_/g, '/');
  if (!body) return null;
  try {
    const pad = body.length % 4 === 0 ? '' : '='.repeat(4 - (body.length % 4));
    const binary = atob(body + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    const name = typeof parsed.n === 'string' ? parsed.n.trim().slice(0, 60) : '';
    if (!name) return null;
    const baseMode = parsed.m === 'light' ? 'light' : 'dark';
    const now = Date.now();
    const bg = normalizeHex(typeof parsed.bg === 'string' ? parsed.bg : undefined, baseMode === 'light' ? '#F5F2EB' : '#0B0B10');
    const surface = normalizeHex(typeof parsed.s === 'string' ? parsed.s : undefined, baseMode === 'light' ? '#FFFFFF' : '#14141C');
    const surfaceElevated = normalizeHex(typeof parsed.se === 'string' ? parsed.se : undefined, surface);
    const accent = normalizeHex(typeof parsed.a === 'string' ? parsed.a : undefined, '#075B9A');
    const accentBright = normalizeHex(typeof parsed.ab === 'string' ? parsed.ab : undefined, accent);
    const accentDeep = normalizeHex(typeof parsed.ad === 'string' ? parsed.ad : undefined, mixHex(accent, '#000000', 0.4));
    return {
      id: `custom-${now}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      description: 'Tema importado por código nxtheme',
      baseMode,
      bg,
      surface,
      surfaceElevated,
      accent,
      accentBright,
      accentDeep,
      text: typeof parsed.t === 'string' && HEX_RE.test(parsed.t) ? parsed.t.toUpperCase() : undefined,
      createdAt: now,
      updatedAt: now,
    };
  } catch {
    return null;
  }
}
