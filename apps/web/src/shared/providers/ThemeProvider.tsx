import {
  FluentProvider,
  createDarkTheme,
  createLightTheme,
  type BrandVariants,
  type Theme,
} from '@fluentui/react-components';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'bf_theme_preference';

/**
 * Accessible Finance Emerald brand ramp anchored on docs/DESIGN.md (#16C784).
 * Stop 80 (#0B7A50) ensures WCAG AA >= 4.5:1 contrast with white text on primary controls
 * and as foreground text on light surfaces; stop 110 (#16C784) shines cleanly in dark mode.
 */
export const BIANCHI_FINANCE_BRAND: BrandVariants = {
  10: '#02170F',
  20: '#032418',
  30: '#043220',
  40: '#053D28',
  50: '#064D32',
  60: '#07593A',
  70: '#096643',
  80: '#0B7A50',
  90: '#0E9260',
  100: '#14B87A',
  110: '#16C784',
  120: '#38E2A1',
  130: '#69F2BE',
  140: '#9AF7D4',
  150: '#C7FCE7',
  160: '#E6F9F1',
};

export const bianchiFinanceLightTheme: Theme = {
  ...createLightTheme(BIANCHI_FINANCE_BRAND),
};

export const bianchiFinanceDarkTheme: Theme = {
  ...createDarkTheme(BIANCHI_FINANCE_BRAND),
  colorBrandForeground1: BIANCHI_FINANCE_BRAND[110],
  colorBrandForeground2: BIANCHI_FINANCE_BRAND[130],
};

function readStoredPreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') {
      return raw;
    }
  } catch {
    // Ignore storage quota/privacy restrictions.
  }
  return 'system';
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredPreference);
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemTheme(media.matches ? 'dark' : 'light');

    const handleChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'dark' : 'light');
    };
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage write errors.
      }
    }
  }, []);

  const resolvedTheme: ResolvedTheme = preference === 'system' ? systemTheme : preference;
  const fluentTheme = resolvedTheme === 'dark' ? bianchiFinanceDarkTheme : bianchiFinanceLightTheme;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = resolvedTheme;
      document.documentElement.style.colorScheme = resolvedTheme;
    }
  }, [resolvedTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, resolvedTheme, setPreference }),
    [preference, resolvedTheme, setPreference],
  );

  return (
    <ThemeContext.Provider value={value}>
      <FluentProvider theme={fluentTheme} style={{ minHeight: '100vh' }}>
        {children}
      </FluentProvider>
    </ThemeContext.Provider>
  );
}

export function useThemePreference(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useThemePreference must be used inside ThemeProvider');
  }
  return ctx;
}
