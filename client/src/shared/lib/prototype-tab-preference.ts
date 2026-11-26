const KEY_OF_LAST_SELECTED_PROTOTYPE_TAB = "volvelle:prototype:last-tab";

type PrototypeTab = "overview" | "variants";

const isPrototypeTab = (value: string | null): value is PrototypeTab =>
  value === "overview" || value === "variants";

const getLastSelectedPrototypeTab = (): PrototypeTab | null => {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const value = window.localStorage.getItem(KEY_OF_LAST_SELECTED_PROTOTYPE_TAB);
    return isPrototypeTab(value) ? value : null;
  } catch {
    return null;
  }
};

const saveLastSelectedPrototypeTab = (tab: PrototypeTab): void => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(KEY_OF_LAST_SELECTED_PROTOTYPE_TAB, tab);
  } catch {
    // Storage may be unavailable in restricted webviews; the URL still remains authoritative.
  }
};

export {
  getLastSelectedPrototypeTab,
  isPrototypeTab,
  KEY_OF_LAST_SELECTED_PROTOTYPE_TAB,
  saveLastSelectedPrototypeTab,
};
export type { PrototypeTab };
