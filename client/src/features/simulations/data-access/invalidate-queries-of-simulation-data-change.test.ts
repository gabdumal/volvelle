import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vite-plus/test";

import type { EventOfSimulationDataChanged } from "@/shared/api/events";

import {
  getQueryKeyPrefixesOfSimulationDataChanges,
  invalidateQueriesOfSimulationDataChanges,
} from "@/features/simulations/data-access/invalidate-queries-of-simulation-data-change";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";

const COUNT_OF_SIMULATION_QUERIES_IN_TEST = 10;
const COUNT_OF_EXPECTED_QUERY_KEY_PREFIXES = 4;

const queryClients: QueryClient[] = [];

const createQueryClient = (): QueryClient => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClients.push(queryClient);
  return queryClient;
};

const seedQueryCache = (queryClient: QueryClient): void => {
  const keys = [
    keysOfSimulation.queue(),
    keysOfSimulation.queueStatus(),
    keysOfSimulation.detail("simulation-1"),
    keysOfSimulation.detail("simulation-2"),
    keysOfSimulation.list("variant-1"),
    keysOfSimulation.list("variant-2"),
    keysOfSimulation.summary("simulation-1"),
    keysOfSimulation.summary("simulation-2"),
    keysOfSimulation.trials("simulation-1"),
    keysOfSimulation.trials("simulation-2"),
  ] as const;

  for (const queryKey of keys) {
    queryClient.setQueryData(queryKey, { cached: true });
  }
};

const eventOfSimulationDataChanged = (
  overrides: Partial<EventOfSimulationDataChanged>,
): EventOfSimulationDataChanged => ({
  scopes: [],
  ...overrides,
});

afterEach(() => {
  for (const queryClient of queryClients) {
    queryClient.clear();
  }
  queryClients.length = 0;
});

describe("Simulation data-change invalidation", () => {
  it("invalidates only queue projections for a queue-scoped event", async () => {
    const queryClient = createQueryClient();
    seedQueryCache(queryClient);

    await invalidateQueriesOfSimulationDataChanges(queryClient, [
      eventOfSimulationDataChanged({ scopes: ["queue"] }),
    ]);

    expect(queryClient.getQueryState(keysOfSimulation.queue())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keysOfSimulation.queueStatus())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keysOfSimulation.detail("simulation-1"))?.isInvalidated).toBe(
      false,
    );
    expect(queryClient.getQueryState(keysOfSimulation.list("variant-1"))?.isInvalidated).toBe(
      false,
    );
  });

  it("invalidates the identified Simulation and Variant list without touching other records", async () => {
    const queryClient = createQueryClient();
    seedQueryCache(queryClient);

    await invalidateQueriesOfSimulationDataChanges(queryClient, [
      eventOfSimulationDataChanged({
        idOfSimulation: "simulation-1",
        idOfVariant: "variant-1",
        scopes: ["simulation"],
      }),
    ]);

    expect(queryClient.getQueryState(keysOfSimulation.detail("simulation-1"))?.isInvalidated).toBe(
      true,
    );
    expect(queryClient.getQueryState(keysOfSimulation.list("variant-1"))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keysOfSimulation.detail("simulation-2"))?.isInvalidated).toBe(
      false,
    );
    expect(queryClient.getQueryState(keysOfSimulation.list("variant-2"))?.isInvalidated).toBe(
      false,
    );
  });

  it("invalidates trial-slot occupancy, summary, and trial history for the identified Simulation", async () => {
    const queryClient = createQueryClient();
    seedQueryCache(queryClient);

    await invalidateQueriesOfSimulationDataChanges(queryClient, [
      eventOfSimulationDataChanged({
        idOfSimulation: "simulation-1",
        scopes: ["summary", "trials"],
      }),
    ]);

    expect(queryClient.getQueryState(keysOfSimulation.summary("simulation-1"))?.isInvalidated).toBe(
      true,
    );
    expect(queryClient.getQueryState(keysOfSimulation.trials("simulation-1"))?.isInvalidated).toBe(
      true,
    );
    expect(queryClient.getQueryState(keysOfSimulation.queueStatus())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keysOfSimulation.queue())?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(keysOfSimulation.summary("simulation-2"))?.isInvalidated).toBe(
      false,
    );
    expect(queryClient.getQueryState(keysOfSimulation.trials("simulation-2"))?.isInvalidated).toBe(
      false,
    );
  });

  it("refreshes status, progress, history, and trial-slot occupancy for a trial-only event", async () => {
    const queryClient = createQueryClient();
    seedQueryCache(queryClient);

    await invalidateQueriesOfSimulationDataChanges(queryClient, [
      eventOfSimulationDataChanged({
        idOfSimulation: "simulation-1",
        idOfVariant: "variant-1",
        scopes: ["trials"],
      }),
    ]);

    expect(queryClient.getQueryState(keysOfSimulation.detail("simulation-1"))?.isInvalidated).toBe(
      true,
    );
    expect(queryClient.getQueryState(keysOfSimulation.summary("simulation-1"))?.isInvalidated).toBe(
      true,
    );
    expect(queryClient.getQueryState(keysOfSimulation.trials("simulation-1"))?.isInvalidated).toBe(
      true,
    );
    expect(queryClient.getQueryState(keysOfSimulation.queueStatus())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keysOfSimulation.list("variant-1"))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keysOfSimulation.list("variant-2"))?.isInvalidated).toBe(
      false,
    );
    expect(queryClient.getQueryState(keysOfSimulation.detail("simulation-2"))?.isInvalidated).toBe(
      false,
    );
    expect(queryClient.getQueryState(keysOfSimulation.summary("simulation-2"))?.isInvalidated).toBe(
      false,
    );
    expect(queryClient.getQueryState(keysOfSimulation.trials("simulation-2"))?.isInvalidated).toBe(
      false,
    );
  });

  it("falls back to broad invalidation when the event omits identifiers", async () => {
    const queryClient = createQueryClient();
    seedQueryCache(queryClient);

    await invalidateQueriesOfSimulationDataChanges(queryClient, [
      eventOfSimulationDataChanged({
        scopes: ["queue", "simulation", "summary", "trials"],
      }),
    ]);

    const queryKeys = [
      keysOfSimulation.queue(),
      keysOfSimulation.queueStatus(),
      keysOfSimulation.detail("simulation-1"),
      keysOfSimulation.detail("simulation-2"),
      keysOfSimulation.list("variant-1"),
      keysOfSimulation.list("variant-2"),
      keysOfSimulation.summary("simulation-1"),
      keysOfSimulation.summary("simulation-2"),
      keysOfSimulation.trials("simulation-1"),
      keysOfSimulation.trials("simulation-2"),
    ] as const;

    for (const queryKey of queryKeys) {
      expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
    }
  });

  it("coalesces duplicate invalidation prefixes from event bursts", async () => {
    const queryClient = createQueryClient();
    seedQueryCache(queryClient);

    const events = [
      eventOfSimulationDataChanged({
        idOfSimulation: "simulation-1",
        idOfVariant: "variant-1",
        scopes: ["queue", "simulation"],
      }),
      eventOfSimulationDataChanged({
        idOfSimulation: "simulation-1",
        idOfVariant: "variant-1",
        scopes: ["queue", "simulation"],
      }),
    ];

    expect(getQueryKeyPrefixesOfSimulationDataChanges(events)).toHaveLength(
      COUNT_OF_EXPECTED_QUERY_KEY_PREFIXES,
    );

    await invalidateQueriesOfSimulationDataChanges(queryClient, events);

    expect(queryClient.getQueryCache().getAll()).toHaveLength(COUNT_OF_SIMULATION_QUERIES_IN_TEST);
    expect(queryClient.getQueryState(keysOfSimulation.queue())?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keysOfSimulation.detail("simulation-1"))?.isInvalidated).toBe(
      true,
    );
  });
});
