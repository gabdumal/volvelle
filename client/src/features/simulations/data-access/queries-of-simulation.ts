import { queryOptions } from "@tanstack/react-query";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import {
  apiOfSimulation,
  isNotFoundErrorOfSimulation,
} from "@/features/simulations/data-access/api-of-simulation";
import { MILLISECONDS_PER_SECOND, SECONDS_PER_MINUTE } from "@/shared/lib/time";

const MILLISECONDS_OF_ACTIVE_SIMULATION_REFRESH = MILLISECONDS_PER_SECOND;
// The queue is shared with other windows and processes; keep idle polling responsive to their work.
const MILLISECONDS_OF_QUEUE_REFRESH = MILLISECONDS_PER_SECOND;
const MINUTES_OF_AGENT_DISCOVERY_STALE_TIME = 5;

const STATUS_OF_ACTIVE_SIMULATION = new Set([
  "queued",
  "running",
  "pausing",
  "stopping",
  "cancelling",
]);

const shouldPollSimulation = (simulation: DtoOfSimulation | null): boolean =>
  simulation !== null && STATUS_OF_ACTIVE_SIMULATION.has(simulation.status);

const keysOfSimulation = {
  agentsForVariant: (idOfVariant: string) =>
    ["simulations", "agents-for-variant", idOfVariant] as const,
  all: ["simulations"] as const,
  configurationsOfAgentsForVariant: (idOfVariant: string, registeredNames: readonly string[]) =>
    ["simulations", "agent-configurations", idOfVariant, ...registeredNames] as const,
  detail: (idOfSimulation: string) => ["simulations", "detail", idOfSimulation] as const,
  listOfVariant: (idOfVariant: string) => ["simulations", "variant", idOfVariant] as const,
  queue: () => ["simulations", "queue"] as const,
  queueStatus: () => ["simulations", "queue-status"] as const,
  summary: (idOfSimulation: string) => ["simulations", "summary", idOfSimulation] as const,
  trials: (idOfSimulation: string) => ["simulations", "trials", idOfSimulation] as const,
};

const queriesOfSimulation = {
  agentsForVariant: (idOfVariant: string) =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.listLudiiAgentsForVariant(idOfVariant),
      queryKey: keysOfSimulation.agentsForVariant(idOfVariant),
      staleTime:
        MINUTES_OF_AGENT_DISCOVERY_STALE_TIME * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND,
    }),
  configurationsOfAgentsForVariant: (idOfVariant: string, registeredNames: readonly string[]) => {
    const uniqueRegisteredNames = [...new Set(registeredNames)].sort();
    return queryOptions({
      queryFn: async () =>
        await apiOfSimulation.inspectLudiiAgentsForVariant(idOfVariant, uniqueRegisteredNames),
      queryKey: keysOfSimulation.configurationsOfAgentsForVariant(
        idOfVariant,
        uniqueRegisteredNames,
      ),
      staleTime:
        MINUTES_OF_AGENT_DISCOVERY_STALE_TIME * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND,
    });
  },
  detail: (idOfSimulation: string) =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.get(idOfSimulation),
      queryKey: keysOfSimulation.detail(idOfSimulation),
      refetchInterval: (query) =>
        !isNotFoundErrorOfSimulation(query.state.error) &&
        shouldPollSimulation(query.state.data ?? null)
          ? MILLISECONDS_OF_ACTIVE_SIMULATION_REFRESH
          : false,
    }),
  listOfVariant: (idOfVariant: string) =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.listOfVariant(idOfVariant),
      queryKey: keysOfSimulation.listOfVariant(idOfVariant),
      refetchInterval: (query) =>
        !isNotFoundErrorOfSimulation(query.state.error) &&
        query.state.data?.some((simulation) => shouldPollSimulation(simulation)) === true
          ? MILLISECONDS_OF_ACTIVE_SIMULATION_REFRESH
          : false,
    }),
  queue: () =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.listQueued(),
      queryKey: keysOfSimulation.queue(),
      refetchInterval: (query) =>
        isNotFoundErrorOfSimulation(query.state.error) ? false : MILLISECONDS_OF_QUEUE_REFRESH,
    }),
  queueStatus: () =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.getQueueStatus(),
      queryKey: keysOfSimulation.queueStatus(),
      refetchInterval: MILLISECONDS_OF_QUEUE_REFRESH,
    }),
  summary: (idOfSimulation: string, isPolling = false) =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.getSummary(idOfSimulation),
      queryKey: keysOfSimulation.summary(idOfSimulation),
      refetchInterval: (query) =>
        isPolling && !isNotFoundErrorOfSimulation(query.state.error)
          ? MILLISECONDS_OF_ACTIVE_SIMULATION_REFRESH
          : false,
    }),
  trials: (idOfSimulation: string, isPolling = false) =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.listTrials(idOfSimulation),
      queryKey: keysOfSimulation.trials(idOfSimulation),
      refetchInterval: (query) =>
        isPolling && !isNotFoundErrorOfSimulation(query.state.error)
          ? MILLISECONDS_OF_ACTIVE_SIMULATION_REFRESH
          : false,
    }),
};

export {
  keysOfSimulation,
  MILLISECONDS_OF_QUEUE_REFRESH,
  queriesOfSimulation,
  shouldPollSimulation,
};
