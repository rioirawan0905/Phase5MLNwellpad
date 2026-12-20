export type ThemeId = 'ocean' | 'emerald' | 'petroleum' | 'amber' | 'indigo';

export interface ThemePalette {
  id: ThemeId;
  name: string;
  swatch: string;
  primary: string;
  primaryHover: string;
  planLight: string;
  actual: string;
  navActive: string;
  tint: string;
  border: string;
  forecast: string;
  series: string[];
}

export const THEME_STORAGE_KEY = 'mln_wellpads_theme';

export const THEMES: ThemePalette[] = [
  {
    id: 'ocean',
    name: 'Ocean Blue',
    swatch: '#1d4ed8',
    primary: '#1d4ed8',
    primaryHover: '#1e40af',
    planLight: '#93c5fd',
    actual: '#0f766e',
    navActive: '#0f172a',
    tint: '#eff6ff',
    border: '#bfdbfe',
    forecast: '#d97706',
    series: ['#0f766e', '#1d4ed8', '#d97706', '#be123c', '#6d28d9', '#0369a1', '#15803d', '#c2410c'],
  },
  {
    id: 'emerald',
    name: 'Emerald Field',
    swatch: '#047857',
    primary: '#047857',
    primaryHover: '#065f46',
    planLight: '#6ee7b7',
    actual: '#0d9488',
    navActive: '#064e3b',
    tint: '#ecfdf5',
    border: '#a7f3d0',
    forecast: '#d97706',
    series: ['#047857', '#0284c7', '#d97706', '#b91c1c', '#7c3aed', '#0f766e', '#4d7c0f', '#c2410c'],
  },
  {
    id: 'petroleum',
    name: 'Petroleum Teal',
    swatch: '#0e7490',
    primary: '#0e7490',
    primaryHover: '#155e75',
    planLight: '#67e8f9',
    actual: '#059669',
    navActive: '#164e63',
    tint: '#ecfeff',
    border: '#a5f3fc',
    forecast: '#ea580c',
    series: ['#0e7490', '#059669', '#ea580c', '#9f1239', '#4f46e5', '#0369a1', '#ca8a04', '#64748b'],
  },
  {
    id: 'amber',
    name: 'Industrial Amber',
    swatch: '#b45309',
    primary: '#b45309',
    primaryHover: '#92400e',
    planLight: '#fcd34d',
    actual: '#0f766e',
    navActive: '#292524',
    tint: '#fffbeb',
    border: '#fde68a',
    forecast: '#c2410c',
    series: ['#b45309', '#0f766e', '#1d4ed8', '#9f1239', '#57534e', '#15803d', '#7e22ce', '#0369a1'],
  },
  {
    id: 'indigo',
    name: 'Royal Indigo',
    swatch: '#4338ca',
    primary: '#4338ca',
    primaryHover: '#3730a3',
    planLight: '#a5b4fc',
    actual: '#0d9488',
    navActive: '#1e1b4b',
    tint: '#eef2ff',
    border: '#c7d2fe',
    forecast: '#d97706',
    series: ['#4338ca', '#0d9488', '#d97706', '#be123c', '#0284c7', '#7e22ce', '#15803d', '#ea580c'],
  },
];

export function getThemePalette(id: ThemeId): ThemePalette {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}

export function loadStoredTheme(): ThemeId {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
    if (saved && THEMES.some((t) => t.id === saved)) return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'ocean';
}
