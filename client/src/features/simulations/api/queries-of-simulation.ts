import { queryOptions } from "@tanstack/react-query";

import { apiOfSimulation } from "@/features/simulations/api/api-of-simulation";

const MINUTES_OF_AGENT_DISCOVERY_STALE_TIME = 5;
const MILLISECONDS_PER_SECOND = 1_000;
const SECONDS_PER_MINUTE = 60;

const keysOfSimulation = {
  agentsForVariant: (idOfVariant: string) =>
    ["simulations", "agents-for-variant", idOfVariant] as const,
  all: ["simulations"] as const,
};

const queriesOfSimulation = {
  agentsForVariant: (idOfVariant: string) =>
    queryOptions({
      queryFn: async () => await apiOfSimulation.listLudiiAgentsForVariant(idOfVariant),
      queryKey: keysOfSimulation.agentsForVariant(idOfVariant),
      staleTime:
        MINUTES_OF_AGENT_DISCOVERY_STALE_TIME * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND,
    }),
};

export { keysOfSimulation, queriesOfSimulation };
