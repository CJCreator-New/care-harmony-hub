import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore } from 'react';

type Theme = 'dark' | 'light' | 'system';

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  resolvedTheme: 'dark' | 'light';
}

// The default covers components rendered on their own, such as in tests: light, and switching does nothing.
const ThemeContext = createContext<ThemeContextType>({
  theme: 'system',
  setTheme: () => undefined,
  resolvedTheme: 'light',
});

const DARK_QUERY = '(prefers-color-scheme: dark)';
const mediaQuery = () =>
  typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null;

const subscribeToSystem = (onChange: () => void) => {
  const query = mediaQuery();
  query?.addEventListener?.('change', onChange);
  return () => query?.removeEventListener?.('change', onChange);
};
const systemPrefersDark = () => mediaQuery()?.matches ?? false;

/** `index.html` applies the same class before first paint; this keeps it in step afterwards. */
export function ThemeProvider({
  children,
  defaultTheme = 'system',
  storageKey = 'caresync-theme',
}: {
  children: React.ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
}) {
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem(storageKey) as Theme) || defaultTheme
  );
  const systemIsDark = useSyncExternalStore(subscribeToSystem, systemPrefersDark);
  const resolvedTheme = theme === 'system' ? (systemIsDark ? 'dark' : 'light') : theme;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(resolvedTheme);
  }, [resolvedTheme]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme: (next) => {
          localStorage.setItem(storageKey, next);
          setTheme(next);
        },
        resolvedTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
