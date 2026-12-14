import type { QueryClient, QueryKey } from "@tanstack/react-query";

import type {
  EventOfSimulationDataChanged,
  ScopeOfSimulationDataChange,
} from "@/shared/api/events";

import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";

const COUNT_OF_NO_QUERY_KEY_PREFIXES = 0;

const isQueryKeyWithinPrefix = (queryKey: QueryKey, prefix: QueryKey): boolean =>
  prefix.length <= queryKey.length &&
  prefix.every((partOfPrefix, index) => queryKey[index] === partOfPrefix);

const getQueryKeyPrefixesOfSimulationDataChanges = (
  events: readonly EventOfSimulationDataChanged[],
): QueryKey[] => {
  const prefixesBySerializedKey = new Map<string, QueryKey>();

  const addPrefix = (prefix: QueryKey): void => {
    prefixesBySerializedKey.set(prefix.map(String).join("\u0000"), prefix);
  };

  const addSimulationScope = (event: EventOfSimulationDataChanged): void => {
    const { idOfSimulation } = event;
    const { idOfVariant } = event;

    addPrefix(
      typeof idOfSimulation === "string"
        ? keysOfSimulation.detail(idOfSimulation)
        : keysOfSimulation.details(),
    );
    addPrefix(
      typeof idOfVariant === "string"
        ? keysOfSimulation.list(idOfVariant)
        : keysOfSimulation.lists(),
    );
  };

  const addSummaryScope = (event: EventOfSimulationDataChanged): void => {
    const { idOfSimulation } = event;

    addPrefix(
      typeof idOfSimulation === "string"
        ? keysOfSimulation.summary(idOfSimulation)
        : keysOfSimulation.summaries(),
    );
  };

  const addTrialsScope = (event: EventOfSimulationDataChanged): void => {
    // Trial state drives detail status, progress summary, trial history, and trial-slot occupancy.
    addSimulationScope(event);
    addSummaryScope(event);
    addPrefix(keysOfSimulation.queueStatus());
    const { idOfSimulation } = event;

    addPrefix(
      typeof idOfSimulation === "string"
        ? keysOfSimulation.trials(idOfSimulation)
        : keysOfSimulation.trialsOfAll(),
    );
  };

  const handlersOfScope: Record<
    ScopeOfSimulationDataChange,
    (event: EventOfSimulationDataChanged) => void
  > = {
    queue: () => {
      addPrefix(keysOfSimulation.queue());
      addPrefix(keysOfSimulation.queueStatus());
    },
    simulation: addSimulationScope,
    summary: addSummaryScope,
    trials: addTrialsScope,
  };

  for (const event of events) {
    for (const scope of event.scopes) {
      handlersOfScope[scope](event);
    }
  }

  return [...prefixesBySerializedKey.values()];
};

const invalidateQueriesOfSimulationDataChanges = async (
  queryClient: QueryClient,
  events: readonly EventOfSimulationDataChanged[],
): Promise<void> => {
  const prefixes = getQueryKeyPrefixesOfSimulationDataChanges(events);
  if (prefixes.length === COUNT_OF_NO_QUERY_KEY_PREFIXES) {
    return;
  }

  await queryClient.invalidateQueries({
    predicate: (query) => prefixes.some((prefix) => isQueryKeyWithinPrefix(query.queryKey, prefix)),
  });
};

export { getQueryKeyPrefixesOfSimulationDataChanges, invalidateQueriesOfSimulationDataChanges };
