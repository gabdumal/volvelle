import type { QueryClient, QueryKey } from "@tanstack/react-query";

import type {
  DataOfDevelopmentQuery,
  IdOfDevelopmentQuery,
} from "@/shared/development/registry-of-development-queries";
import type { OverrideOfDevelopmentQuery } from "@/shared/development/types-of-development-scenarios";

import { getRuntimeOfDevelopmentOverrides } from "@/shared/development/runtime-of-development-overrides";

interface PropsOfExecuteQueryWithDevelopmentState<TIdOfQuery extends IdOfDevelopmentQuery> {
  executeQuery: () => Promise<NoInfer<DataOfDevelopmentQuery<TIdOfQuery>>>;
  idOfQuery: TIdOfQuery;
  queryClient: QueryClient;
  queryKey: QueryKey;
  signal: AbortSignal;
}

const createErrorOfAbortedQuery = (signal: AbortSignal): Error => {
  const reason: unknown = signal.reason;
  if (reason instanceof Error) {
    return reason;
  }

  return new DOMException("The query was aborted.", "AbortError");
};

const throwIfQueryWasAborted = (signal: AbortSignal): void => {
  if (signal.aborted) {
    throw createErrorOfAbortedQuery(signal);
  }
};

const waitUntilQueryIsAborted = async (signal: AbortSignal): Promise<never> => {
  if (signal.aborted) {
    throw createErrorOfAbortedQuery(signal);
  }

  await new Promise<void>((resolve) => {
    const resolveWhenAborted = (): void => {
      signal.removeEventListener("abort", resolveWhenAborted);
      resolve();
    };

    signal.addEventListener("abort", resolveWhenAborted, { once: true });

    if (signal.aborted) {
      resolveWhenAborted();
    }
  });

  throw createErrorOfAbortedQuery(signal);
};

const waitForQueryOverrideDelay = async (delayMs: number, signal: AbortSignal): Promise<void> => {
  throwIfQueryWasAborted(signal);

  await new Promise<void>((resolve, reject) => {
    let timeout: ReturnType<typeof setTimeout> | null = null;
    const abortDelay = (): void => {
      if (timeout !== null) {
        clearTimeout(timeout);
      }
      signal.removeEventListener("abort", abortDelay);
      reject(createErrorOfAbortedQuery(signal));
    };
    const finishDelay = (): void => {
      signal.removeEventListener("abort", abortDelay);
      resolve();
    };

    signal.addEventListener("abort", abortDelay, { once: true });

    if (signal.aborted) {
      abortDelay();
      return;
    }

    timeout = setTimeout(finishDelay, delayMs);
  });
};

interface ParametersOfExecutingQueryOverride<TData> {
  idOfQuery: string;
  override: OverrideOfDevelopmentQuery<TData>;
  queryClient: QueryClient;
  queryKey: QueryKey;
  signal: AbortSignal;
}

const executeQueryOverride = async <TData>({
  idOfQuery,
  override,
  queryClient,
  queryKey,
  signal,
}: ParametersOfExecutingQueryOverride<TData>): Promise<TData> => {
  switch (override.state) {
    case "idle":
      throw new Error(
        `The "${idOfQuery}" query must be disabled to render its idle development state.`,
      );

    case "pending":
      return await waitUntilQueryIsAborted(signal);

    case "error":
      if (typeof override.delayMs === "number") {
        await waitForQueryOverrideDelay(override.delayMs, signal);
      }
      throwIfQueryWasAborted(signal);
      throw new Error(override.error.message);

    case "success":
      if (typeof override.delayMs === "number") {
        await waitForQueryOverrideDelay(override.delayMs, signal);
      }
      throwIfQueryWasAborted(signal);
      return override.data;

    case "refresh-error":
      if (typeof override.delayMs === "number") {
        await waitForQueryOverrideDelay(override.delayMs, signal);
      }
      throwIfQueryWasAborted(signal);
      queryClient.setQueryData(queryKey, override.data);
      throw new Error(override.error.message);

    default: {
      const unhandledOverride: never = override;
      throw new Error("Unsupported development query override.", {
        cause: unhandledOverride,
      });
    }
  }
};

const executeQueryWithDevelopmentState = async <TIdOfQuery extends IdOfDevelopmentQuery>({
  executeQuery,
  idOfQuery,
  queryClient,
  queryKey,
  signal,
}: PropsOfExecuteQueryWithDevelopmentState<TIdOfQuery>): Promise<
  DataOfDevelopmentQuery<TIdOfQuery>
> => {
  const override: OverrideOfDevelopmentQuery<DataOfDevelopmentQuery<TIdOfQuery>> | null =
    getRuntimeOfDevelopmentOverrides().getOverrideOfQuery(idOfQuery);

  if (override === null) {
    throwIfQueryWasAborted(signal);
    return await executeQuery();
  }

  return await executeQueryOverride({ idOfQuery, override, queryClient, queryKey, signal });
};

export { executeQueryWithDevelopmentState };
