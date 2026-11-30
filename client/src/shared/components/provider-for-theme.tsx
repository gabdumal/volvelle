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

interface PropsOfProviderForTheme {
  children: ReactNode;
  defaultTheme?: Theme;
  disableTransitionOnChange?: boolean;
  keyOfStorage?: string;
}

interface StateOfProviderForTheme {
  setTheme: (theme: Theme) => void;
  theme: Theme;
}

const QUERY_OF_COLOR_SCHEME = "(prefers-color-scheme: dark)";
const VALUES_OF_THEME: Theme[] = ["dark", "light", "system"];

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
  window.matchMedia(QUERY_OF_COLOR_SCHEME).matches ? "dark" : "light";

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
  typeof value === "string" && VALUES_OF_THEME.some((theme) => theme === value);

const contextOfThemeProvider = createContext<StateOfProviderForTheme | null>(null);

const ProviderForTheme = ({
  children,
  defaultTheme = "system",
  disableTransitionOnChange = true,
  keyOfStorage = "theme",
}: PropsOfProviderForTheme) => {
  const [stateOfTheme, setStateOfTheme] = useState<Theme>(() => {
    const storedTheme = getLocalStorageItem(keyOfStorage);
    return isTheme(storedTheme) ? storedTheme : defaultTheme;
  });
  const refOfThemeState = useRef(stateOfTheme);

  const commitTheme = useCallback((nextTheme: Theme) => {
    refOfThemeState.current = nextTheme;
    setStateOfTheme(nextTheme);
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
    applyTheme(stateOfTheme);

    const mediaQuery = stateOfTheme === "system" ? window.matchMedia(QUERY_OF_COLOR_SCHEME) : null;
    const handleChange = () => {
      applyTheme("system");
    };

    mediaQuery?.addEventListener("change", handleChange);

    return () => {
      mediaQuery?.removeEventListener("change", handleChange);
    };
  }, [applyTheme, stateOfTheme]);

  useEffect(() => {
    setLocalStorageItem(keyOfStorage, stateOfTheme);
    refOfThemeState.current = stateOfTheme;
  }, [keyOfStorage, stateOfTheme]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      if (isEditableTarget(event.target) || event.key.toLowerCase() !== "d") {
        return;
      }

      commitTheme(getNextTheme(refOfThemeState.current));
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

      if (event.key !== null && event.key !== keyOfStorage) {
        return;
      }

      commitTheme(isTheme(event.newValue) ? event.newValue : defaultTheme);
    };

    window.addEventListener("storage", handleStorageChange);

    return () => {
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [commitTheme, defaultTheme, keyOfStorage]);

  const value = useMemo(
    () => ({
      setTheme,
      theme: stateOfTheme,
    }),
    [setTheme, stateOfTheme],
  );

  return (
    <contextOfThemeProvider.Provider value={value}>{children}</contextOfThemeProvider.Provider>
  );
};

const useTheme = () => {
  const context = useContext(contextOfThemeProvider);

  if (context === null) {
    throw new Error("The useTheme hook must be used within a ProviderForTheme.");
  }

  return context;
};

export { ProviderForTheme, isTheme, useTheme };
export type { Theme };
