import { getLocalStorageItem, setLocalStorageItem } from "@/shared/lib/local-storage";

const KEY_OF_LAST_SELECTED_TAB_FOR_PROTOTYPE = "volvelle:prototype:last-tab";

type TabOfPrototype = "overview" | "variants";

const isTabOfPrototype = (value: string | null): value is TabOfPrototype =>
  value === "overview" || value === "variants";

const getLastSelectedTabOfPrototype = (): TabOfPrototype | null => {
  const value = getLocalStorageItem(KEY_OF_LAST_SELECTED_TAB_FOR_PROTOTYPE);
  return isTabOfPrototype(value) ? value : null;
};

const saveLastSelectedTabOfPrototype = (tab: TabOfPrototype): void => {
  setLocalStorageItem(KEY_OF_LAST_SELECTED_TAB_FOR_PROTOTYPE, tab);
};

export {
  getLastSelectedTabOfPrototype,
  isTabOfPrototype,
  KEY_OF_LAST_SELECTED_TAB_FOR_PROTOTYPE,
  saveLastSelectedTabOfPrototype,
};
export type { TabOfPrototype };
