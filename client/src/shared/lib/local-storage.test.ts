import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  getLocalStorageItem,
  isLocalStorageArea,
  setLocalStorageItem,
} from "@/shared/lib/local-storage";

describe("local storage helpers", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("recognizes only the local storage area", () => {
    expect(isLocalStorageArea(window.localStorage)).toBe(true);
    expect(isLocalStorageArea(window.sessionStorage)).toBe(false);
    expect(isLocalStorageArea(null)).toBe(false);
  });

  it("reads and writes preferences", () => {
    setLocalStorageItem("volvelle:test", "saved");

    expect(getLocalStorageItem("volvelle:test")).toBe("saved");
  });

  it("returns null when storage reads are unavailable", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage is unavailable.");
    });

    expect(getLocalStorageItem("volvelle:test")).toBeNull();
  });

  it("does not interrupt the application when storage writes are unavailable", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage is unavailable.");
    });

    expect(() => {
      setLocalStorageItem("volvelle:test", "saved");
    }).not.toThrow();
  });
});
