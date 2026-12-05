import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  KEY_OF_LAST_SELECTED_TAB_FOR_PROTOTYPE,
  getLastSelectedTabOfPrototype,
} from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-preferences/-preference-for-prototype-tab";
import { usePrototypeTabPreference } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/-preferences/-use-prototype-tab-preference";

interface OptionsOfNavigation {
  replace: boolean;
  search: (previous: Record<string, unknown>) => Record<string, unknown>;
  viewTransition: boolean;
}

const navigate = vi.hoisted(() =>
  vi.fn(async (_options: OptionsOfNavigation): Promise<void> => {
    await Promise.resolve();
  }),
);

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
}));

beforeEach(() => {
  navigate.mockClear();
  window.localStorage.clear();
});

describe("usePrototypeTabPreference", () => {
  it("derives the selected tab from the stored preference when the URL has no tab", () => {
    window.localStorage.setItem(KEY_OF_LAST_SELECTED_TAB_FOR_PROTOTYPE, "variants");

    const { result } = renderHook(() => usePrototypeTabPreference());

    expect(result.current.selectedTab).toBe("variants");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("prefers the URL tab and persists a user-selected tab", () => {
    window.localStorage.setItem(KEY_OF_LAST_SELECTED_TAB_FOR_PROTOTYPE, "overview");

    const { result } = renderHook(() => usePrototypeTabPreference("variants"));

    expect(result.current.selectedTab).toBe("variants");
    expect(getLastSelectedTabOfPrototype()).toBe("overview");

    act(() => {
      result.current.handleTabChange("overview");
    });

    const optionsOfNavigation = navigate.mock.lastCall?.[0];

    if (!optionsOfNavigation) {
      throw new Error("Expected the tab change to navigate.");
    }

    expect(optionsOfNavigation.replace).toBe(true);
    expect(optionsOfNavigation.viewTransition).toBe(false);
    expect(optionsOfNavigation.search({ searchTerm: "chess", tab: "variants" })).toEqual({
      searchTerm: "chess",
      tab: "overview",
    });
    expect(getLastSelectedTabOfPrototype()).toBe("overview");
  });

  it("ignores unsupported tab values", () => {
    const { result } = renderHook(() => usePrototypeTabPreference("overview"));

    act(() => {
      result.current.handleTabChange("unsupported");
    });

    expect(navigate).not.toHaveBeenCalled();
    expect(getLastSelectedTabOfPrototype()).toBeNull();
  });
});
