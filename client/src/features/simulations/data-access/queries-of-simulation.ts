import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import type { DataOfDevelopmentQuery } from "@/shared/development/registry-of-development-queries";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { MILLISECONDS_PER_SECOND, SECONDS_PER_MINUTE } from "@/shared/lib/time";
import { queryFunctionWithDevelopmentState } from "@/shared/query/query-function-with-development-state";

const MINUTES_OF_SIMULATION_CREATION_DATA_STALE_TIME = 5;
const MILLISECONDS_OF_SIMULATION_CREATION_DATA_STALE_TIME =
  MINUTES_OF_SIMULATION_CREATION_DATA_STALE_TIME * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND;
const MILLISECONDS_BETWEEN_WORKER_USAGE_REFRESHES = 2_000;
const OFFSET_OF_FIRST_TRIAL_PAGE = 0;

const OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION = {
  refetchOnReconnect: "always",
  refetchOnWindowFocus: "always",
} as const;

const keysOfSimulation = {
  agentConfigurations: (idOfVariant: string, registeredNames: readonly string[]) =>
    ["simulations", "agent-configurations", idOfVariant, ...registeredNames] as const,
  all: ["simulations"] as const,
  creationRequirements: (idOfVariant: string) =>
    ["simulations", "creation-requirements", idOfVariant] as const,
  detail: (idOfSimulation: string) => ["simulations", "detail", idOfSimulation] as const,
  details: () => ["simulations", "detail"] as const,
  list: (idOfVariant: string) => ["simulations", "list", idOfVariant] as const,
  lists: () => ["simulations", "list"] as const,
  queue: () => ["simulations", "queue"] as const,
  queueStatus: () => ["simulations", "queue-status"] as const,
  summaries: () => ["simulations", "summary"] as const,
  summary: (idOfSimulation: string) => ["simulations", "summary", idOfSimulation] as const,
  trials: (idOfSimulation: string) => ["simulations", "trials", idOfSimulation] as const,
  trialsOfAll: () => ["simulations", "trials"] as const,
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
      ...OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION,
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:detail",
        async () => await apiOfSimulation.get(idOfSimulation),
      ),
      queryKey: keysOfSimulation.detail(idOfSimulation),
    }),
  list: (idOfVariant: string) =>
    queryOptions<DataOfDevelopmentQuery<"simulations:list">>({
      ...OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION,
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:list",
        async () => await apiOfSimulation.list(idOfVariant),
      ),
      queryKey: keysOfSimulation.list(idOfVariant),
    }),
  queue: () =>
    queryOptions<DataOfDevelopmentQuery<"simulations:queue">>({
      ...OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION,
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:queue",
        async () => await apiOfSimulation.listQueued(),
      ),
      queryKey: keysOfSimulation.queue(),
    }),
  queueStatus: () =>
    queryOptions<DataOfDevelopmentQuery<"simulations:queue-status">>({
      ...OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION,
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:queue-status",
        async () => await apiOfSimulation.getQueueStatus(),
      ),
      queryKey: keysOfSimulation.queueStatus(),
      refetchInterval: MILLISECONDS_BETWEEN_WORKER_USAGE_REFRESHES,
    }),
  summary: (idOfSimulation: string) =>
    queryOptions<DataOfDevelopmentQuery<"simulations:summary">>({
      ...OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION,
      queryFn: queryFunctionWithDevelopmentState(
        "simulations:summary",
        async () => await apiOfSimulation.getSummary(idOfSimulation),
      ),
      queryKey: keysOfSimulation.summary(idOfSimulation),
    }),
  trials: (idOfSimulation: string) =>
    infiniteQueryOptions({
      ...OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION,
      getNextPageParam: (lastPage) => lastPage.nextOffset,
      initialPageParam: OFFSET_OF_FIRST_TRIAL_PAGE,
      queryFn: queryFunctionWithDevelopmentState<"simulations:trials", number>(
        "simulations:trials",
        async ({ pageParam } = {}) =>
          await apiOfSimulation.listTrials(idOfSimulation, pageParam ?? OFFSET_OF_FIRST_TRIAL_PAGE),
      ),
      queryKey: keysOfSimulation.trials(idOfSimulation),
    }),
};

export { keysOfSimulation, MILLISECONDS_BETWEEN_WORKER_USAGE_REFRESHES, queriesOfSimulation };
