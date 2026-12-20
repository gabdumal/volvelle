import { queryOptions } from "@tanstack/react-query";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { parseResultOfTrial } from "@/features/simulations/data-access/schemas-of-simulation";

const MILLISECONDS_BETWEEN_QUEUE_STATUS_REFRESHES = 2_000;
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
  progress: (idOfSimulation: string) => ["simulations", "progress", idOfSimulation] as const,
  progresses: () => ["simulations", "progress"] as const,
  queue: () => ["simulations", "queue"] as const,
  queueStatus: () => ["simulations", "queue-status"] as const,
  summaries: () => ["simulations", "summary"] as const,
  summary: (idOfSimulation: string) => ["simulations", "summary", idOfSimulation] as const,
  trialResult: (idOfSimulation: string, idOfTrial: string) =>
    [...keysOfSimulation.trialResults(idOfSimulation), idOfTrial] as const,
  trialResults: (idOfSimulation: string) =>
    ["simulations", "trial-result", idOfSimulation] as const,
  trials: (idOfSimulation: string) => ["simulations", "trials", idOfSimulation] as const,
  trialsOfAll: () => ["simulations", "trials"] as const,
};

const queriesOfSimulation = {
  agentConfigurations: (idOfVariant: string, registeredNames: readonly string[]) => {
    const uniqueRegisteredNames = [...new Set(registeredNames)].sort();
    return queryOptions({
      queryFn: async () => await apiOfSimulation.inspectAgents(idOfVariant, uniqueRegisteredNames),
      queryKey: keysOfSimulation.agentConfigurations(idOfVariant, uniqueRegisteredNames),
    });
  },
  creationRequirements: (idOfVariant: string) =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.getCreationRequirements(idOfVariant),
      queryKey: keysOfSimulation.creationRequirements(idOfVariant),
    }),
  detail: (idOfSimulation: string) =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.get(idOfSimulation),
      queryKey: keysOfSimulation.detail(idOfSimulation),
    }),
  list: (idOfVariant: string) =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.list(idOfVariant),
      queryKey: keysOfSimulation.list(idOfVariant),
    }),
  queue: () =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.listQueued(),
      queryKey: keysOfSimulation.queue(),
    }),
  progress: (idOfSimulation: string) =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.getProgress(idOfSimulation),
      queryKey: keysOfSimulation.progress(idOfSimulation),
    }),
  queueStatus: () =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.getQueueStatus(),
      queryKey: keysOfSimulation.queueStatus(),
    }),
  summary: (idOfSimulation: string) =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.getSummary(idOfSimulation),
      queryKey: keysOfSimulation.summary(idOfSimulation),
    }),
  trialResult: (idOfSimulation: string, idOfTrial: string) =>
    queryOptions({
      queryFn: async () =>
        parseResultOfTrial(await apiOfSimulation.getTrialResult(idOfSimulation, idOfTrial)),
      queryKey: keysOfSimulation.trialResult(idOfSimulation, idOfTrial),
    }),
  trials: (idOfSimulation: string) =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.listTrials(idOfSimulation),
      queryKey: keysOfSimulation.trials(idOfSimulation),
    }),
};

export { keysOfSimulation, MILLISECONDS_BETWEEN_QUEUE_STATUS_REFRESHES, queriesOfSimulation };
