import type { ThemeId } from '../types';

export interface ThemeOption {
  id: ThemeId;
  name: string;
  badge: string;
  description: string;
  isDark: boolean;
  preview: {
    bg: string;
    surface: string;
    sidebar: string;
    accent: string;
  };
}

export const THEMES: ThemeOption[] = [
  {
    id: 'light',
    name: 'Светлая классическая',
    badge: 'По умолчанию',
    description: 'Фирменный стиль «Раскрой Про»: светлая рабочая область, тёмная панель навигации и оранжевый акцент.',
    isDark: false,
    preview: {
      bg: '#f1f3f6',
      surface: '#ffffff',
      sidebar: '#151c24',
      accent: '#dd4b19',
    },
  },
  {
    id: 'steel_cad',
    name: 'Сталь и индиго (CAD)',
    badge: 'Инженерная',
    description: 'Холодный технический фон, стальная навигация и строгий синий акцент в стиле конструкторских САПР.',
    isDark: false,
    preview: {
      bg: '#eaeff5',
      surface: '#ffffff',
      sidebar: '#1e293b',
      accent: '#2563eb',
    },
  },
  {
    id: 'dark',
    name: 'Тёмная графитовая',
    badge: 'Вечер / Цех',
    description: 'Мягкий графитовый фон без бликов с акцентом на ключевых действиях для работы при приглушённом свете.',
    isDark: true,
    preview: {
      bg: '#16191f',
      surface: '#1e222a',
      sidebar: '#12151b',
      accent: '#dd4b19',
    },
  },
  {
    id: 'dark_emerald',
    name: 'Тёмный изумруд (Контраст)',
    badge: 'У станка',
    description: 'Глубокий антрацит с контрастными границами карточек и изумрудным акцентом для цеховых мониторов.',
    isDark: true,
    preview: {
      bg: '#0b0f14',
      surface: '#141b23',
      sidebar: '#070a0e',
      accent: '#10b981',
    },
  },
];

export const THEME_STORAGE_KEY = 'raskroy_pdf_theme';

export function loadSavedTheme(): ThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw && THEMES.some((t) => t.id === raw)) {
      return raw as ThemeId;
    }
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

export function applyTheme(theme: ThemeId): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}
