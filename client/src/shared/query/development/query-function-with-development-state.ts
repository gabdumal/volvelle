import type { QueryFunction } from "@tanstack/react-query";

import type {
  DataOfDevelopmentQuery,
  IdOfDevelopmentQuery,
} from "@/shared/development/registry-of-development-queries";
import type { OverrideOfDevelopmentQuery } from "@/shared/development/types-of-development-scenarios";

import { getRuntimeOfDevelopmentOverrides } from "@/shared/development/runtime-of-development-overrides";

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

const executeQueryOverride = async <TData>(
  override: OverrideOfDevelopmentQuery<TData>,
  signal: AbortSignal,
  setQueryData: (data: TData) => void,
): Promise<TData> => {
  switch (override.state) {
    case "pending":
      return await waitUntilQueryIsAborted(signal);

    case "error":
      if (typeof override.delayMs === "number") {
        await waitForQueryOverrideDelay(override.delayMs, signal);
      }
      throwIfQueryWasAborted(signal);
      throw new Error(override.error.message);

    case "error-with-data":
      if (typeof override.delayMs === "number") {
        await waitForQueryOverrideDelay(override.delayMs, signal);
      }
      throwIfQueryWasAborted(signal);
      setQueryData(override.data);
      throw new Error(override.error.message);

    case "success":
      if (typeof override.delayMs === "number") {
        await waitForQueryOverrideDelay(override.delayMs, signal);
      }
      throwIfQueryWasAborted(signal);
      return override.data;

    default: {
      const unhandledOverride: never = override;
      throw new Error("Unsupported development query override.", {
        cause: unhandledOverride,
      });
    }
  }
};

/** Wraps a query function with its active scenario override and consumes TanStack Query's signal. */
const queryFunctionWithDevelopmentState =
  <TIdOfQuery extends IdOfDevelopmentQuery>(
    idOfQuery: TIdOfQuery,
    executeQuery: () => Promise<NoInfer<DataOfDevelopmentQuery<TIdOfQuery>>>,
  ): QueryFunction<DataOfDevelopmentQuery<TIdOfQuery>> =>
  async ({ client, queryKey, signal }) => {
    const override: OverrideOfDevelopmentQuery<DataOfDevelopmentQuery<TIdOfQuery>> | null =
      getRuntimeOfDevelopmentOverrides().getOverrideOfQuery(idOfQuery);

    if (override === null) {
      throwIfQueryWasAborted(signal);
      return await executeQuery();
    }

    return await executeQueryOverride(override, signal, (data) => {
      client.setQueryData(queryKey, (cachedData) => cachedData ?? data);
    });
  };

export { queryFunctionWithDevelopmentState };
