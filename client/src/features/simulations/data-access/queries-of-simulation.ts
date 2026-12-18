import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import type { ResponseOfTrialPage_Serialize } from "@/shared/api/generated/simulations/commands";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { MILLISECONDS_PER_SECOND, SECONDS_PER_MINUTE } from "@/shared/lib/time";
import { queryFunctionWithAbort } from "@/shared/query/query-function-with-abort";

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
    return queryOptions({
      queryFn: queryFunctionWithAbort(
        async () => await apiOfSimulation.inspectAgents(idOfVariant, uniqueRegisteredNames),
      ),
      queryKey: keysOfSimulation.agentConfigurations(idOfVariant, uniqueRegisteredNames),
      retry: false,
      staleTime: MILLISECONDS_OF_SIMULATION_CREATION_DATA_STALE_TIME,
    });
  },
  creationRequirements: (idOfVariant: string) =>
    queryOptions({
      queryFn: queryFunctionWithAbort(
        async () => await apiOfSimulation.getCreationRequirements(idOfVariant),
      ),
      queryKey: keysOfSimulation.creationRequirements(idOfVariant),
      staleTime: MILLISECONDS_OF_SIMULATION_CREATION_DATA_STALE_TIME,
    }),
  detail: (idOfSimulation: string) =>
    queryOptions({
      ...OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION,
      queryFn: queryFunctionWithAbort(async () => await apiOfSimulation.get(idOfSimulation)),
      queryKey: keysOfSimulation.detail(idOfSimulation),
    }),
  list: (idOfVariant: string) =>
    queryOptions({
      ...OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION,
      queryFn: queryFunctionWithAbort(async () => await apiOfSimulation.list(idOfVariant)),
      queryKey: keysOfSimulation.list(idOfVariant),
    }),
  queue: () =>
    queryOptions({
      ...OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION,
      queryFn: queryFunctionWithAbort(async () => await apiOfSimulation.listQueued()),
      queryKey: keysOfSimulation.queue(),
    }),
  queueStatus: () =>
    queryOptions({
      ...OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION,
      queryFn: queryFunctionWithAbort(async () => await apiOfSimulation.getQueueStatus()),
      queryKey: keysOfSimulation.queueStatus(),
      refetchInterval: MILLISECONDS_BETWEEN_WORKER_USAGE_REFRESHES,
    }),
  summary: (idOfSimulation: string) =>
    queryOptions({
      ...OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION,
      queryFn: queryFunctionWithAbort(async () => await apiOfSimulation.getSummary(idOfSimulation)),
      queryKey: keysOfSimulation.summary(idOfSimulation),
    }),
  trials: (idOfSimulation: string) =>
    infiniteQueryOptions({
      ...OPTIONS_OF_SIMULATION_QUERY_RECONCILIATION,
      getNextPageParam: (lastPage) => lastPage.nextOffset,
      initialPageParam: OFFSET_OF_FIRST_TRIAL_PAGE,
      queryFn: queryFunctionWithAbort<ResponseOfTrialPage_Serialize, number>(
        async ({ pageParam } = {}) =>
          await apiOfSimulation.listTrials(idOfSimulation, pageParam ?? OFFSET_OF_FIRST_TRIAL_PAGE),
      ),
      queryKey: keysOfSimulation.trials(idOfSimulation),
    }),
};

export { keysOfSimulation, MILLISECONDS_BETWEEN_WORKER_USAGE_REFRESHES, queriesOfSimulation };
