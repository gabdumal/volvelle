import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  KEY_OF_LAST_SELECTED_TAB_FOR_PROTOTYPE,
  getLastSelectedTabOfPrototype,
  isTabOfPrototype,
  saveLastSelectedTabOfPrototype,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-preferences/-preference-for-prototype-tab";

const VALID_TAB_OVERVIEW = "overview";
const VALID_TAB_VARIANTS = "variants";
const INVALID_TAB = "simulations";

afterEach(() => {
  window.localStorage.clear();
});

describe("Prototype tab preference", () => {
  it("recognizes only supported prototype tabs", () => {
    expect(isTabOfPrototype(VALID_TAB_OVERVIEW)).toBe(true);
    expect(isTabOfPrototype(VALID_TAB_VARIANTS)).toBe(true);
    expect(isTabOfPrototype(INVALID_TAB)).toBe(false);
    expect(isTabOfPrototype(null)).toBe(false);
  });

  it("returns no preference when storage has no valid tab", () => {
    expect(getLastSelectedTabOfPrototype()).toBeNull();
    window.localStorage.setItem(KEY_OF_LAST_SELECTED_TAB_FOR_PROTOTYPE, INVALID_TAB);
    expect(getLastSelectedTabOfPrototype()).toBeNull();
  });

  it("persists and restores the last selected tab", () => {
    saveLastSelectedTabOfPrototype(VALID_TAB_VARIANTS);

    expect(getLastSelectedTabOfPrototype()).toBe(VALID_TAB_VARIANTS);
  });
});
