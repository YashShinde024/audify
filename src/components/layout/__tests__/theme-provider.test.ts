import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  LEGACY_THEME_STORAGE_KEYS,
  readStoredTheme,
  resolveInitialTheme,
} from "../theme-provider";

describe("Theme Provider (Static-Compatible Client Resolution)", () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    globalThis.window = originalWindow;
    vi.restoreAllMocks();
  });

  function mockBrowser(storageMap: Record<string, string>, prefersDark: boolean, throwOnStorage = false) {
    const localStorage = {
      getItem: (key: string) => {
        if (throwOnStorage) throw new Error("SecurityError: storage denied");
        return Object.prototype.hasOwnProperty.call(storageMap, key) ? storageMap[key] : null;
      },
      setItem: (key: string, val: string) => {
        if (throwOnStorage) throw new Error("SecurityError: storage denied");
        storageMap[key] = val;
      },
    };
    const matchMedia = (query: string) => ({
      matches: query.includes("dark") ? prefersDark : !prefersDark,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    globalThis.window = { localStorage, matchMedia } as unknown as Window & typeof globalThis;
  }

  beforeEach(() => {
    mockBrowser({}, false);
  });

  it("defaults to dark theme in SSR (no window)", () => {
    globalThis.window = undefined as unknown as Window & typeof globalThis;
    expect(readStoredTheme()).toBeNull();
    expect(resolveInitialTheme()).toBe(DEFAULT_THEME);
    expect(DEFAULT_THEME).toBe("dark");
  });

  it("reads the canonical audify-theme storage key first", () => {
    mockBrowser({ [THEME_STORAGE_KEY]: "light", [LEGACY_THEME_STORAGE_KEYS[0]]: "dark" }, true);
    expect(readStoredTheme()).toBe("light");
    expect(resolveInitialTheme()).toBe("light");
  });

  it("falls back to legacy storage keys when canonical key is absent", () => {
    mockBrowser({ [LEGACY_THEME_STORAGE_KEYS[0]]: "dark" }, false);
    expect(readStoredTheme()).toBe("dark");
    expect(resolveInitialTheme()).toBe("dark");

    mockBrowser({ [LEGACY_THEME_STORAGE_KEYS[1]]: "light" }, true);
    expect(readStoredTheme()).toBe("light");
    expect(resolveInitialTheme()).toBe("light");
  });

  it("ignores invalid stored values and falls back to OS preference", () => {
    mockBrowser({ [THEME_STORAGE_KEY]: "midnight-purple" }, false);
    expect(readStoredTheme()).toBeNull();
    expect(resolveInitialTheme()).toBe("light");

    mockBrowser({ [THEME_STORAGE_KEY]: "invalid" }, true);
    expect(resolveInitialTheme()).toBe("dark");
  });

  it("handles unavailable browser storage gracefully (private mode)", () => {
    mockBrowser({}, false, true);
    expect(readStoredTheme()).toBeNull();
    expect(resolveInitialTheme()).toBe("light");

    mockBrowser({}, true, true);
    expect(resolveInitialTheme()).toBe("dark");
  });
});
