import type { QueryFunction, QueryKey } from "@tanstack/react-query";

import type {
  DataOfDevelopmentQuery,
  IdOfDevelopmentQuery,
} from "@/shared/development/registry-of-development-queries";

const createErrorOfAbortedQuery = (signal: AbortSignal): Error => {
  const reason: unknown = signal.reason;
  if (reason instanceof Error) {
    return reason;
  }

  return new DOMException("The query was aborted.", "AbortError");
};

/**
 * Adds scenario overrides only in development builds. The implementation containing the
 * scenario registry is dynamically imported behind Vite's compile-time DEV flag, so it is
 * absent from production bundles.
 */
const queryFunctionWithDevelopmentState =
  <TIdOfQuery extends IdOfDevelopmentQuery, TPageParam extends number = never>(
    idOfQuery: TIdOfQuery,
    executeQuery: (context?: {
      pageParam?: TPageParam;
    }) => Promise<NoInfer<DataOfDevelopmentQuery<TIdOfQuery>>>,
  ): QueryFunction<DataOfDevelopmentQuery<TIdOfQuery>, QueryKey, TPageParam> =>
  async ({ client, pageParam, queryKey, signal }) => {
    if (signal.aborted) {
      throw createErrorOfAbortedQuery(signal);
    }

    const context: { pageParam?: TPageParam } = {};
    if (typeof pageParam === "number") {
      context.pageParam = pageParam;
    }
    const execute = async () => await executeQuery(context);

    if (!import.meta.env.DEV) {
      return await execute();
    }

    const { executeQueryWithDevelopmentState } =
      await import("@/shared/query/development/query-function-with-development-state.dev");

    return await executeQueryWithDevelopmentState({
      executeQuery: execute,
      idOfQuery,
      queryClient: client,
      queryKey,
      signal,
    });
  };

export { queryFunctionWithDevelopmentState };
