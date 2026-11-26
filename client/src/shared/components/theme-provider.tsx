import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  getLocalStorageItem,
  isLocalStorageArea,
  setLocalStorageItem,
} from "@/shared/lib/local-storage";

type Theme = "dark" | "light" | "system";
type ResolvedTheme = "dark" | "light";

interface ThemeProviderProps {
  children: ReactNode;
  defaultTheme?: Theme;
  disableTransitionOnChange?: boolean;
  storageKey?: string;
}

interface ThemeProviderState {
  setTheme: (theme: Theme) => void;
  theme: Theme;
}

const COLOR_SCHEME_QUERY = "(prefers-color-scheme: dark)";
const THEME_VALUES: Theme[] = ["dark", "light", "system"];

const disableTransitionsTemporarily = () => {
  const style = document.createElement("style");
  style.appendChild(
    document.createTextNode(
      "*,*::before,*::after{-webkit-transition:none!important;transition:none!important}",
    ),
  );
  document.head.appendChild(style);

  return () => {
    window.getComputedStyle(document.body);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        style.remove();
      });
    });
  };
};

const getSystemTheme = (): ResolvedTheme =>
  window.matchMedia(COLOR_SCHEME_QUERY).matches ? "dark" : "light";

const getNextTheme = (currentTheme: Theme): Theme => {
  if (currentTheme === "dark") {
    return "light";
  }

  if (currentTheme === "light") {
    return "dark";
  }

  return getSystemTheme() === "dark" ? "light" : "dark";
};

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  if (target.isContentEditable) {
    return true;
  }

  return target.closest("input, textarea, select, [contenteditable='true']") !== null;
};

const isTheme = (value: unknown): value is Theme =>
  typeof value === "string" && THEME_VALUES.some((theme) => theme === value);

const themeProviderContext = createContext<ThemeProviderState | null>(null);

const ThemeProvider = ({
  children,
  defaultTheme = "system",
  disableTransitionOnChange = true,
  storageKey = "theme",
}: ThemeProviderProps) => {
  const [themeState, setThemeState] = useState<Theme>(() => {
    const storedTheme = getLocalStorageItem(storageKey);
    return isTheme(storedTheme) ? storedTheme : defaultTheme;
  });
  const themeStateRef = useRef(themeState);

  const commitTheme = useCallback((nextTheme: Theme) => {
    themeStateRef.current = nextTheme;
    setThemeState(nextTheme);
  }, []);

  const setTheme = useCallback(
    (nextTheme: Theme) => {
      commitTheme(nextTheme);
    },
    [commitTheme],
  );

  const applyTheme = useCallback(
    (nextTheme: Theme) => {
      const root = document.documentElement;
      const resolvedTheme = nextTheme === "system" ? getSystemTheme() : nextTheme;

      root.classList.remove("light", "dark");
      root.classList.add(resolvedTheme);

      if (disableTransitionOnChange) {
        const restoreTransitions = disableTransitionsTemporarily();
        restoreTransitions();
      }
    },
    [disableTransitionOnChange],
  );

  useEffect(() => {
    applyTheme(themeState);

    const mediaQuery = themeState === "system" ? window.matchMedia(COLOR_SCHEME_QUERY) : null;
    const handleChange = () => {
      applyTheme("system");
    };

    mediaQuery?.addEventListener("change", handleChange);

    return () => {
      mediaQuery?.removeEventListener("change", handleChange);
    };
  }, [applyTheme, themeState]);

  useEffect(() => {
    setLocalStorageItem(storageKey, themeState);
    themeStateRef.current = themeState;
  }, [storageKey, themeState]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      if (isEditableTarget(event.target) || event.key.toLowerCase() !== "d") {
        return;
      }

      commitTheme(getNextTheme(themeStateRef.current));
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [commitTheme]);

  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (!isLocalStorageArea(event.storageArea)) {
        return;
      }

      if (event.key !== null && event.key !== storageKey) {
        return;
      }

      commitTheme(isTheme(event.newValue) ? event.newValue : defaultTheme);
    };

    window.addEventListener("storage", handleStorageChange);

    return () => {
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [commitTheme, defaultTheme, storageKey]);

  const value = useMemo(
    () => ({
      setTheme,
      theme: themeState,
    }),
    [setTheme, themeState],
  );

  return <themeProviderContext.Provider value={value}>{children}</themeProviderContext.Provider>;
};

const useTheme = () => {
  const context = useContext(themeProviderContext);

  if (context === null) {
    throw new Error("The useTheme hook must be used within a ThemeProvider.");
  }

  return context;
};

export { ThemeProvider, isTheme, useTheme };
export type { Theme };
