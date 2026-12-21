"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

export const DEFAULT_THEME: Theme = "dark";
export const THEME_STORAGE_KEY = "audify-theme";
export const LEGACY_THEME_STORAGE_KEYS = ["audiomorph-theme", "svaraya-theme"] as const;

/**
 * Reads a persisted explicit theme preference from localStorage (checking the
 * canonical key first, then legacy keys). Returns null if none is stored or if
 * storage is unavailable (e.g. private browsing / restricted environments).
 */
export function readStoredTheme(): Theme | null {
  if (typeof window === "undefined") return null;
  try {
    const keys = [THEME_STORAGE_KEY, ...LEGACY_THEME_STORAGE_KEYS];
    for (const key of keys) {
      const value = window.localStorage.getItem(key);
      if (value === "dark" || value === "light") {
        return value;
      }
    }
  } catch {
    /* storage unavailable (private mode) — fall through */
  }
  return null;
}

/**
 * Resolves the effective theme: explicit user choice wins, otherwise the
 * OS preference. Mirrors the inline pre-hydration script in layout.tsx so the
 * very first paint already carries the right `dark` class (no FOUC, no
 * hydration mismatch).
 */
export function resolveInitialTheme(): Theme {
  if (typeof window === "undefined") return DEFAULT_THEME;
  const saved = readStoredTheme();
  if (saved) return saved;
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return DEFAULT_THEME;
  }
}

/** Applies (or removes) the `dark` class and updates `color-scheme` on <html>. */
export function applyThemeClass(theme: Theme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
}

const themeListeners = new Set<() => void>();

function notifyThemeListeners() {
  for (const listener of themeListeners) {
    listener();
  }
}

function subscribeTheme(listener: () => void): () => void {
  themeListeners.add(listener);

  let media: MediaQueryList | null = null;
  const onSystemChange = () => {
    // Follow OS preference only while the user has not made an explicit choice.
    if (readStoredTheme() === null) {
      applyThemeClass(resolveInitialTheme());
      listener();
    }
  };

  const onStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === THEME_STORAGE_KEY ||
      (LEGACY_THEME_STORAGE_KEYS as readonly string[]).includes(event.key)
    ) {
      applyThemeClass(resolveInitialTheme());
      listener();
    }
  };

  try {
    media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", onSystemChange);
  } catch {
    media = null;
  }

  window.addEventListener("storage", onStorage);

  return () => {
    themeListeners.delete(listener);
    media?.removeEventListener("change", onSystemChange);
    window.removeEventListener("storage", onStorage);
  };
}

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: DEFAULT_THEME,
  toggleTheme: () => {},
  setTheme: () => {},
});

export function ThemeProvider({
  children,
  initialTheme = DEFAULT_THEME,
}: {
  children: React.ReactNode;
  initialTheme?: Theme;
}) {
  // Deterministic SSR snapshot matches <html className="... dark"> so there is
  // zero hydration mismatch; client snapshot immediately reflects the resolved
  // browser preference (already painted by the pre-hydration script).
  const theme = useSyncExternalStore(
    subscribeTheme,
    resolveInitialTheme,
    () => initialTheme
  );
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    applyThemeClass(theme);
  }, [theme]);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  const setTheme = useCallback((newTheme: Theme) => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.add("theme-transitioning");
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
      }
    }

    const updateDOM = () => {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, newTheme);
      } catch {
        /* ignore unavailable storage */
      }
      applyThemeClass(newTheme);
      notifyThemeListeners();
    };

    if (typeof document !== "undefined" && "startViewTransition" in document) {
      (document as unknown as { startViewTransition: (cb: () => void) => void }).startViewTransition(updateDOM);
    } else {
      updateDOM();
    }

    if (typeof document !== "undefined") {
      transitionTimerRef.current = setTimeout(() => {
        document.documentElement.classList.remove("theme-transitioning");
        transitionTimerRef.current = null;
      }, 450);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [setTheme, theme]);

  const value = useMemo(
    () => ({ theme, toggleTheme, setTheme }),
    [theme, toggleTheme, setTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
