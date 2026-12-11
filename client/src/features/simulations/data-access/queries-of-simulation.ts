import { queryOptions } from "@tanstack/react-query";

import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";
import type { DataOfDevelopmentQuery } from "@/shared/development/registry-of-development-queries";

import {
  apiOfSimulation,
  isNotFoundErrorOfSimulation,
} from "@/features/simulations/data-access/api-of-simulation";
import { isActiveStatusOfSimulation } from "@/features/simulations/model/status-of-simulation";
import { MILLISECONDS_PER_SECOND, SECONDS_PER_MINUTE } from "@/shared/lib/time";
import { queryFunctionWithDevelopmentState } from "@/shared/query/query-function-with-development-state";

const MILLISECONDS_OF_ACTIVE_SIMULATION_REFRESH = MILLISECONDS_PER_SECOND;
// The queue is shared with other windows and processes; keep idle polling responsive to their work.
const MILLISECONDS_OF_QUEUE_REFRESH = MILLISECONDS_PER_SECOND;
const MINUTES_OF_SIMULATION_CREATION_DATA_STALE_TIME = 5;
const MILLISECONDS_OF_SIMULATION_CREATION_DATA_STALE_TIME =
  MINUTES_OF_SIMULATION_CREATION_DATA_STALE_TIME * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND;

const shouldPollSimulation = (
  simulation: Pick<ResponseOfSimulationDetails, "status"> | null,
): boolean => simulation !== null && isActiveStatusOfSimulation(simulation.status);

const getRefetchIntervalOfQueue = (error: unknown): number | false =>
  isNotFoundErrorOfSimulation(error) ? false : MILLISECONDS_OF_QUEUE_REFRESH;

const keysOfSimulation = {
  agentConfigurations: (idOfVariant: string, registeredNames: readonly string[]) =>
    ["simulations", "agent-configurations", idOfVariant, ...registeredNames] as const,
  all: ["simulations"] as const,
  creationRequirements: (idOfVariant: string) =>
    ["simulations", "creation-requirements", idOfVariant] as const,
  detail: (idOfSimulation: string) => ["simulations", "detail", idOfSimulation] as const,
  details: () => ["simulations", "detail"] as const,
  list: (idOfVariant: string) => ["simulations", "list", idOfVariant] as const,
  queue: () => ["simulations", "queue"] as const,
  queueStatus: () => ["simulations", "queue-status"] as const,
  summary: (idOfSimulation: string) => ["simulations", "summary", idOfSimulation] as const,
  trials: (idOfSimulation: string) => ["simulations", "trials", idOfSimulation] as const,
};

const queriesOfSimulation = {
  agentConfigurations: (idOfVariant: string, registeredNames: readonly string[]) => {
    const uniqueRegisteredNames = [...new Set(registeredNames)].sort();
    return queryOptions<DataOfDevelopmentQuery<"simulations:agent-configurations">>({
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:agent-configurations",
        async () => await apiOfSimulation.inspectAgents(idOfVariant, uniqueRegisteredNames),
      ),
      queryKey: keysOfSimulation.agentConfigurations(idOfVariant, uniqueRegisteredNames),
      retry: false,
      staleTime: MILLISECONDS_OF_SIMULATION_CREATION_DATA_STALE_TIME,
    });
  },
  creationRequirements: (idOfVariant: string) =>
    queryOptions<DataOfDevelopmentQuery<"simulations:creation-requirements">>({
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:creation-requirements",
        async () => await apiOfSimulation.getCreationRequirements(idOfVariant),
      ),
      queryKey: keysOfSimulation.creationRequirements(idOfVariant),
      staleTime: MILLISECONDS_OF_SIMULATION_CREATION_DATA_STALE_TIME,
    }),
  detail: (idOfSimulation: string) =>
    queryOptions<DataOfDevelopmentQuery<"simulations:detail">>({
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:detail",
        async () => await apiOfSimulation.get(idOfSimulation),
      ),
      queryKey: keysOfSimulation.detail(idOfSimulation),
      refetchInterval: (query) =>
        !isNotFoundErrorOfSimulation(query.state.error) &&
        shouldPollSimulation(query.state.data ?? null)
          ? MILLISECONDS_OF_ACTIVE_SIMULATION_REFRESH
          : false,
    }),
  list: (idOfVariant: string) =>
    queryOptions<DataOfDevelopmentQuery<"simulations:list">>({
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:list",
        async () => await apiOfSimulation.list(idOfVariant),
      ),
      queryKey: keysOfSimulation.list(idOfVariant),
      refetchInterval: (query) =>
        !isNotFoundErrorOfSimulation(query.state.error) &&
        query.state.data?.some((simulation) => shouldPollSimulation(simulation)) === true
          ? MILLISECONDS_OF_ACTIVE_SIMULATION_REFRESH
          : false,
    }),
  queue: () =>
    queryOptions<DataOfDevelopmentQuery<"simulations:queue">>({
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:queue",
        async () => await apiOfSimulation.listQueued(),
      ),
      queryKey: keysOfSimulation.queue(),
      refetchInterval: (query) => getRefetchIntervalOfQueue(query.state.error),
    }),
  queueStatus: () =>
    queryOptions<DataOfDevelopmentQuery<"simulations:queue-status">>({
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:queue-status",
        async () => await apiOfSimulation.getQueueStatus(),
      ),
      queryKey: keysOfSimulation.queueStatus(),
      refetchInterval: MILLISECONDS_OF_QUEUE_REFRESH,
    }),
  summary: (idOfSimulation: string, isPolling = false) =>
    queryOptions<DataOfDevelopmentQuery<"simulations:summary">>({
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:summary",
        async () => await apiOfSimulation.getSummary(idOfSimulation),
      ),
      queryKey: keysOfSimulation.summary(idOfSimulation),
      refetchInterval: (query) =>
        isPolling && !isNotFoundErrorOfSimulation(query.state.error)
          ? MILLISECONDS_OF_ACTIVE_SIMULATION_REFRESH
          : false,
    }),
  trials: (idOfSimulation: string, isPolling = false) =>
    queryOptions<DataOfDevelopmentQuery<"simulations:trials">>({
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:trials",
        async () => await apiOfSimulation.listTrials(idOfSimulation),
      ),
      queryKey: keysOfSimulation.trials(idOfSimulation),
      refetchInterval: (query) =>
        isPolling && !isNotFoundErrorOfSimulation(query.state.error)
          ? MILLISECONDS_OF_ACTIVE_SIMULATION_REFRESH
          : false,
    }),
};

export {
  getRefetchIntervalOfQueue,
  keysOfSimulation,
  MILLISECONDS_OF_QUEUE_REFRESH,
  queriesOfSimulation,
  shouldPollSimulation,
};
