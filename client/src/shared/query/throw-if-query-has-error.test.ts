import { describe, expect, it } from "vite-plus/test";

import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";

describe("throwIfQueryHasError", () => {
  it("throws a query error even when cached data exists", () => {
    const error = new Error("The query failed.");

    expect(() => {
      throwIfQueryHasError({ error });
    }).toThrow(error);
  });

  it("does not throw when the query has no error", () => {
    expect(() => {
      throwIfQueryHasError({ error: null });
    }).not.toThrow();
  });
});
