import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vite-plus/test";

import { queryFunctionWithAbort } from "@/shared/query/query-function-with-abort";

const createQueryContext = (signal: AbortSignal) => ({
  client: new QueryClient(),
  meta: {},
  queryKey: ["test"] as const,
  signal,
});

describe("queryFunctionWithAbort", () => {
  it("executes the query when its signal is active", async () => {
    const executeQuery = vi.fn(async () => "result");
    const queryFunction = queryFunctionWithAbort(executeQuery);

    await expect(queryFunction(createQueryContext(new AbortController().signal))).resolves.toBe(
      "result",
    );
    expect(executeQuery).toHaveBeenCalledOnce();
  });

  it("does not execute a query whose signal is already aborted", async () => {
    const controller = new AbortController();
    const error = new Error("The query was cancelled.");
    controller.abort(error);
    const executeQuery = vi.fn(async () => "result");
    const queryFunction = queryFunctionWithAbort(executeQuery);

    await expect(queryFunction(createQueryContext(controller.signal))).rejects.toBe(error);
    expect(executeQuery).not.toHaveBeenCalled();
  });
});
