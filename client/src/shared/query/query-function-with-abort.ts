import type { QueryFunction, QueryKey } from "@tanstack/react-query";

const createErrorOfAbortedQuery = (signal: AbortSignal): Error => {
  const reason: unknown = signal.reason;
  if (reason instanceof Error) {
    return reason;
  }

  return new DOMException("The query was aborted.", "AbortError");
};

const queryFunctionWithAbort =
  <TData, TPageParam extends number = never>(
    executeQuery: (context?: { pageParam?: number }) => Promise<TData>,
  ): QueryFunction<TData, QueryKey, TPageParam> =>
  async ({ pageParam, signal }) => {
    if (signal.aborted) {
      throw createErrorOfAbortedQuery(signal);
    }

    const context: { pageParam?: number } = {};
    if (typeof pageParam === "number") {
      context.pageParam = pageParam;
    }

    return await executeQuery(context);
  };

export { queryFunctionWithAbort };
