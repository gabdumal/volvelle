import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { OverridesOfDevelopmentQueries } from "@/shared/development/types-of-development-scenarios";

import { SCHEMAS_OF_DEVELOPMENT_QUERIES } from "@/app/composition/schemas-of-development-queries";
import { initializeDevelopmentOverrides } from "@/shared/development/runtime-of-development-overrides";
import { queryFunctionWithDevelopmentState } from "@/shared/query/development/query-function-with-development-state";

const DELAY_OF_FIXTURE_RESPONSE = 1_000;
const COUNT_OF_ACTIVE_TIMERS_AFTER_ABORT = 0;
const COUNT_OF_ACTIVE_TIMERS_DURING_DELAY = 1;
const COUNT_OF_QUERY_CLIENTS_BEFORE_TEST = 0;
const QUERY_KEY = ["test", "query"] as const;
const queryClients: QueryClient[] = [];

const createQueryClient = (): QueryClient => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity, retry: false } },
  });
  queryClients.push(queryClient);
  return queryClient;
};

const initializeScenario = (queries: OverridesOfDevelopmentQueries): void => {
  initializeDevelopmentOverrides({
    configuration: {
      activeScenario: "test",
      scenarios: { test: { queries } },
    },
    isDevelopment: true,
    schemasOfQueries: SCHEMAS_OF_DEVELOPMENT_QUERIES,
  });
};

afterEach(() => {
  vi.useRealTimers();
  initializeDevelopmentOverrides({
    configuration: null,
    isDevelopment: false,
    schemasOfQueries: SCHEMAS_OF_DEVELOPMENT_QUERIES,
  });
  for (const queryClient of queryClients) {
    queryClient.clear();
  }
  queryClients.length = COUNT_OF_QUERY_CLIENTS_BEFORE_TEST;
});

describe("query function with development state", () => {
  it("executes the real query when no override is configured", async () => {
    const executeQuery = vi.fn(async () => await Promise.resolve([]));
    initializeScenario({});

    await expect(
      createQueryClient().query({
        queryFn: queryFunctionWithDevelopmentState("projects:list", executeQuery),
        queryKey: QUERY_KEY,
      }),
    ).resolves.toEqual([]);
    expect(executeQuery).toHaveBeenCalledOnce();
  });

  it("returns the configured fixture without executing the real query", async () => {
    const executeQuery = vi.fn(async () => await Promise.resolve([]));
    initializeScenario({ "projects:list": { data: [], state: "success" } });

    await expect(
      createQueryClient().query({
        queryFn: queryFunctionWithDevelopmentState("projects:list", executeQuery),
        queryKey: QUERY_KEY,
      }),
    ).resolves.toEqual([]);
    expect(executeQuery).not.toHaveBeenCalled();
  });

  it("throws the configured error without executing the real query", async () => {
    const executeQuery = vi.fn(async () => await Promise.resolve([]));
    initializeScenario({
      "projects:list": { error: { message: "Simulated query failure." }, state: "error" },
    });

    await expect(
      createQueryClient().query({
        queryFn: queryFunctionWithDevelopmentState("projects:list", executeQuery),
        queryKey: QUERY_KEY,
      }),
    ).rejects.toThrow("Simulated query failure.");
    expect(executeQuery).not.toHaveBeenCalled();
  });

  it("retains the configured data when a development refresh fails", async () => {
    const queryClient = createQueryClient();
    const executeQuery = vi.fn(async () => await Promise.resolve([]));
    const data = [{ id: "project", name: "Previously loaded project", notes: "Cached data." }];
    initializeScenario({
      "projects:list": {
        data,
        error: { message: "Simulated refresh failure." },
        state: "error-with-data",
      },
    });

    await expect(
      queryClient.query({
        queryFn: queryFunctionWithDevelopmentState("projects:list", executeQuery),
        queryKey: QUERY_KEY,
      }),
    ).rejects.toThrow("Simulated refresh failure.");

    expect(queryClient.getQueryData(QUERY_KEY)).toEqual(data);
    expect(queryClient.getQueryState(QUERY_KEY)?.status).toBe("error");
    expect(executeQuery).not.toHaveBeenCalled();
  });

  it("rejects refresh-error fixtures that do not match the query response schema", () => {
    expect(() =>
      initializeDevelopmentOverrides({
        configuration: {
          activeScenario: "invalid-refresh-error",
          scenarios: {
            "invalid-refresh-error": {
              queries: {
                "projects:list": {
                  data: [{ id: "project", name: 42, notes: "Invalid fixture." }],
                  error: { message: "Simulated refresh failure." },
                  state: "error-with-data",
                },
              },
            },
          },
        },
        isDevelopment: true,
        schemasOfQueries: SCHEMAS_OF_DEVELOPMENT_QUERIES,
      }),
    ).toThrow("scenarios.invalid-refresh-error.queries.projects:list.data:");
  });

  it("preserves previously cached data when a development refresh fails", async () => {
    const queryClient = createQueryClient();
    const cachedData = [{ id: "cached-project", name: "Cached project", notes: "Existing data." }];
    const fallbackData = [{ id: "fixture-project", name: "Fixture project", notes: "Fallback." }];
    queryClient.setQueryData(QUERY_KEY, cachedData);
    initializeScenario({
      "projects:list": {
        data: fallbackData,
        error: { message: "Simulated refresh failure." },
        state: "error-with-data",
      },
    });

    await expect(
      queryClient.query({
        queryFn: queryFunctionWithDevelopmentState(
          "projects:list",
          async () => await Promise.resolve([]),
        ),
        queryKey: QUERY_KEY,
      }),
    ).rejects.toThrow("Simulated refresh failure.");

    expect(queryClient.getQueryData(QUERY_KEY)).toEqual(cachedData);
    expect(queryClient.getQueryState(QUERY_KEY)?.status).toBe("error");
  });

  it("keeps a pending query pending until TanStack Query cancels it", async () => {
    const executeQuery = vi.fn(async () => await Promise.resolve([]));
    const queryClient = createQueryClient();
    initializeScenario({ "projects:list": { state: "pending" } });

    const pendingQuery = queryClient.query({
      queryFn: queryFunctionWithDevelopmentState("projects:list", executeQuery),
      queryKey: QUERY_KEY,
    });

    await expect(Promise.race([pendingQuery, Promise.resolve("pending")])).resolves.toBe("pending");

    const expectCancellation = expect(pendingQuery).rejects.toBeDefined();
    await queryClient.cancelQueries({ queryKey: QUERY_KEY });
    await expectCancellation;
    expect(executeQuery).not.toHaveBeenCalled();
  });

  it("cancels a delayed fixture response when TanStack Query cancels it", async () => {
    vi.useFakeTimers();
    const queryClient = createQueryClient();
    initializeScenario({
      "projects:list": { data: [], delayMs: DELAY_OF_FIXTURE_RESPONSE, state: "success" },
    });

    const delayedQuery = queryClient.query({
      queryFn: queryFunctionWithDevelopmentState(
        "projects:list",
        async () => await Promise.resolve([]),
      ),
      queryKey: QUERY_KEY,
    });

    expect(vi.getTimerCount()).toBe(COUNT_OF_ACTIVE_TIMERS_DURING_DELAY);
    const expectCancellation = expect(delayedQuery).rejects.toBeDefined();
    await queryClient.cancelQueries({ queryKey: QUERY_KEY });
    await expectCancellation;
    expect(vi.getTimerCount()).toBe(COUNT_OF_ACTIVE_TIMERS_AFTER_ABORT);
  });
});
