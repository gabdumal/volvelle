const getLocalStorageItem = (key: string): string | null => {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage.getItem(key);
  } catch {
    // Storage may be unavailable in restricted WebViews or private contexts.
    return null;
  }
};

const setLocalStorageItem = (key: string, value: string): void => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Preferences are optional; the current in-memory UI state still works.
  }
};

const isLocalStorageArea = (storageArea: Storage | null): boolean => {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    return storageArea === window.localStorage;
  } catch {
    return false;
  }
};

export { getLocalStorageItem, isLocalStorageArea, setLocalStorageItem };
