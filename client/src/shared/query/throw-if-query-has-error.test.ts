import { describe, expect, it } from "vite-plus/test";

import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";

describe("throwIfQueryHasError", () => {
  it("throws when the initial query fails without cached data", () => {
    const error = new Error("The resource could not be loaded.");

    expect(() => throwIfQueryHasError({ error })).toThrow(error);
  });

  it("returns a refresh error when cached data remains available", () => {
    const error = new Error("The background refresh failed.");

    expect(throwIfQueryHasError({ data: { id: "resource-1" }, error })).toBe(error);
  });

  it("throws when a refresh confirms the resource no longer exists", () => {
    const error = new Error("The resource was deleted.");

    expect(() => throwIfQueryHasError({ data: { id: "resource-1" }, error }, () => true)).toThrow(
      error,
    );
  });

  it("returns null when cached data is current", () => {
    expect(throwIfQueryHasError({ data: { id: "resource-1" }, error: null })).toBeNull();
  });
});
