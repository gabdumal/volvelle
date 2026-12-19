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
  promiseOfApplicationPreferencesStore ??= load(FILE_NAME_OF_APPLICATION_PREFERENCES).catch(
    (error: unknown) => {
      promiseOfApplicationPreferencesStore = null;
      throw error;
    },
  );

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
  const [store, setStore] = useState<Store | null>(null);
  const [preferences, setPreferences] = useState<ReadonlyMap<string, unknown>>(new Map());
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isMounted = true;

    loadApplicationPreferencesStore()
      .then(async (loadedStore) => {
        const entries = await loadedStore.entries<unknown>();

        if (!isMounted) {
          return;
        }

        setStore(loadedStore);
        setPreferences(new Map(entries));
        setIsReady(true);
      })
      .catch((error: unknown) => {
        reportPreferenceStoreError(error, "load", FILE_NAME_OF_APPLICATION_PREFERENCES);

        if (isMounted) {
          setIsReady(true);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const setPreference = useCallback(
    (key: string, value: unknown) => {
      setPreferences((currentPreferences) => new Map(currentPreferences).set(key, value));

      if (store !== null) {
        store.set(key, value).catch((error: unknown) => {
          reportPreferenceStoreError(error, "set", key);
        });
      }
    },
    [store],
  );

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
