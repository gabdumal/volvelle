import { describe, expect, it } from "vite-plus/test";

import { stateOfQuery } from "@/shared/query/state-of-query";

describe("stateOfQuery", () => {
  it("prioritizes an error over previously cached data", () => {
    const error = new Error("The query failed.");

    expect(
      stateOfQuery({
        data: ["cached"],
        error,
        isLoading: false,
      }),
    ).toEqual({ error, kind: "error" });
  });

  it("returns loading while an initial query is pending", () => {
    expect(stateOfQuery<string[]>({ error: null, isLoading: true })).toEqual({
      error: null,
      kind: "loading",
    });
  });

  it("returns data after a successful query", () => {
    expect(stateOfQuery({ data: ["project"], error: null, isLoading: false })).toEqual({
      data: ["project"],
      kind: "data",
    });
  });

  it("returns idle when a query has not started", () => {
    expect(stateOfQuery<string[]>({ error: null, isLoading: false })).toEqual({
      error: null,
      kind: "idle",
    });
  });
});
