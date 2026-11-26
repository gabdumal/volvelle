import { getLocalStorageItem, setLocalStorageItem } from "@/shared/lib/local-storage";

const KEY_OF_LAST_SELECTED_PROTOTYPE_TAB = "volvelle:prototype:last-tab";

type PrototypeTab = "overview" | "variants";

const isPrototypeTab = (value: string | null): value is PrototypeTab =>
  value === "overview" || value === "variants";

const getLastSelectedPrototypeTab = (): PrototypeTab | null => {
  const value = getLocalStorageItem(KEY_OF_LAST_SELECTED_PROTOTYPE_TAB);
  return isPrototypeTab(value) ? value : null;
};

const saveLastSelectedPrototypeTab = (tab: PrototypeTab): void => {
  setLocalStorageItem(KEY_OF_LAST_SELECTED_PROTOTYPE_TAB, tab);
};

export {
  getLastSelectedPrototypeTab,
  isPrototypeTab,
  KEY_OF_LAST_SELECTED_PROTOTYPE_TAB,
  saveLastSelectedPrototypeTab,
};
export type { PrototypeTab };
