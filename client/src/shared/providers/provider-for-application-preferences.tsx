import { type Store, load } from "@tauri-apps/plugin-store";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { Spinner } from "@/shared/components/ui/spinner";
import { reportError } from "@/shared/diagnostics/report-error";

const FILE_NAME_OF_APPLICATION_PREFERENCES = "preferences.json";

interface StateOfApplicationPreferences {
  preferences: ReadonlyMap<string, unknown>;
  setPreference: (key: string, value: unknown) => void;
}

const contextOfApplicationPreferences = createContext<StateOfApplicationPreferences | null>(null);

let promiseOfApplicationPreferencesStore: Promise<Store> | null = null;

const loadApplicationPreferencesStore = async (): Promise<Store> => {
  promiseOfApplicationPreferencesStore ??= load(FILE_NAME_OF_APPLICATION_PREFERENCES, {
    autoSave: false,
  }).catch((error: unknown) => {
    promiseOfApplicationPreferencesStore = null;
    throw error;
  });

  return await promiseOfApplicationPreferencesStore;
};

const reportPreferenceStoreError = (error: unknown, operation: string, resource: string) => {
  reportError(error, {
    boundary: "tauri-command",
    component: "ProviderForApplicationPreferences",
    feature: "application-preferences",
    operation,
    resource,
  });
};

const getStoredApplicationPreference = async <Value,>(key: string): Promise<Value | null> => {
  try {
    const store = await loadApplicationPreferencesStore();
    return (await store.get<Value>(key)) ?? null;
  } catch (error) {
    reportPreferenceStoreError(error, "get", key);
    return null;
  }
};

const ProviderForApplicationPreferences = ({ children }: { children: ReactNode }) => {
  const [preferences, setPreferences] = useState<ReadonlyMap<string, unknown>>(new Map());
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const mountState = { isMounted: true };
    let unlistenFromStore: (() => void) | null = null;

    const initializePreferences = async (): Promise<void> => {
      const store = await loadApplicationPreferencesStore();
      const unlisten = await store.onChange<unknown>((key, value) => {
        if (!mountState.isMounted) {
          return;
        }

        setPreferences((currentPreferences) => {
          const nextPreferences = new Map(currentPreferences);
          if (typeof value === "undefined") {
            nextPreferences.delete(key);
          } else {
            nextPreferences.set(key, value);
          }
          return nextPreferences;
        });
      });

      if (!mountState.isMounted) {
        unlisten();
        return;
      }

      unlistenFromStore = unlisten;
      setPreferences(new Map(await store.entries<unknown>()));
    };

    initializePreferences()
      .then(() => {
        if (mountState.isMounted) {
          setIsReady(true);
        }
      })
      .catch((error: unknown) => {
        reportPreferenceStoreError(error, "load", FILE_NAME_OF_APPLICATION_PREFERENCES);
        if (mountState.isMounted) {
          setIsReady(true);
        }
      });

    return () => {
      mountState.isMounted = false;
      unlistenFromStore?.();
    };
  }, []);

  const setPreference = useCallback((key: string, value: unknown): void => {
    loadApplicationPreferencesStore()
      .then(async (store) => {
        await store.set(key, value);
        await store.save();
      })
      .catch((error: unknown) => {
        reportPreferenceStoreError(error, "set", key);
      });
  }, []);

  const value = useMemo(
    () => ({
      preferences,
      setPreference,
    }),
    [preferences, setPreference],
  );

  if (!isReady) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-background">
        <Spinner aria-label="Loading application preferences" className="size-7" />
      </main>
    );
  }

  return (
    <contextOfApplicationPreferences.Provider value={value}>
      {children}
    </contextOfApplicationPreferences.Provider>
  );
};

const useApplicationPreferences = () => {
  const context = useContext(contextOfApplicationPreferences);

  if (context === null) {
    throw new Error(
      "The useApplicationPreferences hook must be used within a ProviderForApplicationPreferences.",
    );
  }

  return context;
};

export {
  ProviderForApplicationPreferences,
  getStoredApplicationPreference,
  useApplicationPreferences,
};
