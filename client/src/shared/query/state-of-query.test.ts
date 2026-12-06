import { describe, expect, it } from "vite-plus/test";

import { stateOfQuery } from "@/shared/query/state-of-query";

describe("stateOfQuery", () => {
  it("keeps cached data available when a background refresh fails", () => {
    const error = new Error("The refresh failed.");

    expect(
      stateOfQuery({
        data: ["cached"],
        error,
        isLoading: false,
      }),
    ).toEqual({ data: ["cached"], kind: "data", refreshError: error });
  });

  it("returns an error when the initial query fails without data", () => {
    const error = new Error("The initial request failed.");

    expect(stateOfQuery<string[]>({ error, isLoading: false })).toEqual({ error, kind: "error" });
  });

  it("returns loading while an initial query is pending", () => {
    expect(stateOfQuery<string[]>({ error: null, isLoading: true })).toEqual({ kind: "loading" });
  });

  it("returns data after a successful query", () => {
    expect(stateOfQuery({ data: ["project"], error: null, isLoading: false })).toEqual({
      data: ["project"],
      kind: "data",
    });
  });

  it("returns idle when a query has not started", () => {
    expect(stateOfQuery<string[]>({ error: null, isLoading: false })).toEqual({ kind: "idle" });
  });
});
