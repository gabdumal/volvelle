import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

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

const getSystemTheme = (): ResolvedTheme => {
  if (window.matchMedia(COLOR_SCHEME_QUERY).matches) {
    return "dark";
  }

  return "light";
};

const getNextTheme = (currentTheme: Theme): Theme => {
  if (currentTheme === "dark") {
    return "light";
  }

  if (currentTheme === "light") {
    return "dark";
  }

  if (getSystemTheme() === "dark") {
    return "light";
  }

  return "dark";
};

const isEditableTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  if (target.isContentEditable) {
    return true;
  }

  const editableParent = target.closest("input, textarea, select, [contenteditable='true']");

  if (editableParent !== null) {
    return true;
  }

  return false;
};

const isTheme = (value: unknown): value is Theme => {
  if (typeof value !== "string") {
    return false;
  }

  return THEME_VALUES.some((theme) => theme === value);
};

const themeProviderContext = createContext<ThemeProviderState | null>(null);

const ThemeProvider = ({
  children,
  defaultTheme = "system",
  disableTransitionOnChange = true,
  storageKey = "theme",
  ...props
}: ThemeProviderProps) => {
  const [themeState, setThemeState] = useState<Theme>(() => {
    const storedTheme = localStorage.getItem(storageKey);

    if (isTheme(storedTheme)) {
      return storedTheme;
    }

    return defaultTheme;
  });

  const setTheme = useCallback(
    (nextTheme: Theme) => {
      localStorage.setItem(storageKey, nextTheme);
      setThemeState(nextTheme);
    },
    [storageKey],
  );

  const applyTheme = useCallback(
    (nextTheme: Theme) => {
      const root = document.documentElement;
      const resolvedTheme: ResolvedTheme = nextTheme === "system" ? getSystemTheme() : nextTheme;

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

    if (mediaQuery !== null) {
      mediaQuery.addEventListener("change", handleChange);
    }

    return () => {
      if (mediaQuery !== null) {
        mediaQuery.removeEventListener("change", handleChange);
      }
    };
  }, [themeState, applyTheme]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }

      if ([event.metaKey, event.ctrlKey, event.altKey].some(Boolean)) {
        return;
      }

      if (isEditableTarget(event.target)) {
        return;
      }

      if (event.key.toLowerCase() !== "d") {
        return;
      }

      setThemeState((currentTheme) => {
        const nextTheme = getNextTheme(currentTheme);
        localStorage.setItem(storageKey, nextTheme);
        return nextTheme;
      });
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [storageKey]);

  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.storageArea !== localStorage) {
        return;
      }

      if (event.key !== storageKey) {
        return;
      }

      if (isTheme(event.newValue)) {
        setThemeState(event.newValue);
        return;
      }

      setThemeState(defaultTheme);
    };

    window.addEventListener("storage", handleStorageChange);

    return () => {
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [defaultTheme, storageKey]);

  const value = useMemo(
    () => ({
      setTheme,
      theme: themeState,
    }),
    [themeState, setTheme],
  );

  return (
    <themeProviderContext.Provider {...props} value={value}>
      {children}
    </themeProviderContext.Provider>
  );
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
