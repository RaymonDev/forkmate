import { useCallback, useEffect, useState } from 'react';
import { readStorage, writeStorage } from './storage';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'forkmate.theme.v1';
const META_COLORS: Record<Theme, string> = { light: '#efeee9', dark: '#141614' };

function systemTheme(): Theme {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function storedTheme(): Theme | null {
  const v = readStorage(STORAGE_KEY);
  return v === 'light' || v === 'dark' ? v : null;
}

/**
 * Light/dark theme. Follows the operating system until the player picks one with the toggle;
 * that choice is remembered. (index.html applies the same logic before React loads, so the page
 * never flashes the wrong theme.)
 */
export function useTheme(): { theme: Theme; toggleTheme: () => void } {
  const [chosen, setChosen] = useState<Theme | null>(storedTheme);
  const [system, setSystem] = useState<Theme>(systemTheme);
  const theme = chosen ?? system;

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = () => setSystem(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLORS[theme]);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    writeStorage(STORAGE_KEY, next);
    setChosen(next);
  }, [theme]);

  return { theme, toggleTheme };
}
