import type { QueryClient, QueryKey } from "@tanstack/react-query";

import type {
  EventOfSimulationDataChanged,
  ScopeOfSimulationDataChange,
} from "@/shared/api/events";

import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";

const queryKeysOfChange = (
  event: EventOfSimulationDataChanged,
  scope: ScopeOfSimulationDataChange,
): QueryKey[] => {
  const { idOfSimulation, idOfVariant } = event;

  switch (scope) {
    case "queue":
      return [keysOfSimulation.queue(), keysOfSimulation.queueStatus()];
    case "simulation":
      return [
        typeof idOfSimulation === "string"
          ? keysOfSimulation.detail(idOfSimulation)
          : keysOfSimulation.details(),
        typeof idOfSimulation === "string"
          ? keysOfSimulation.progress(idOfSimulation)
          : keysOfSimulation.progresses(),
        typeof idOfVariant === "string"
          ? keysOfSimulation.list(idOfVariant)
          : keysOfSimulation.lists(),
      ];
    case "summary":
      return [
        typeof idOfSimulation === "string"
          ? keysOfSimulation.summary(idOfSimulation)
          : keysOfSimulation.summaries(),
      ];
    case "trials":
      return [
        typeof idOfSimulation === "string"
          ? keysOfSimulation.trials(idOfSimulation)
          : keysOfSimulation.trialsOfAll(),
      ];
    default: {
      throw new Error("Unsupported simulation data-change scope.");
    }
  }
};

const invalidateQueriesOfSimulationDataChanges = async (
  queryClient: QueryClient,
  events: readonly EventOfSimulationDataChanged[],
): Promise<void> => {
  const keys = new Map<string, QueryKey>();
  for (const event of events) {
    for (const scope of event.scopes) {
      for (const queryKey of queryKeysOfChange(event, scope)) {
        keys.set(JSON.stringify(queryKey), queryKey);
      }
    }
  }

  await Promise.all(
    [...keys.values()].map(async (queryKey) => {
      await queryClient.invalidateQueries({ queryKey });
    }),
  );
};

export { invalidateQueriesOfSimulationDataChanges, queryKeysOfChange };
