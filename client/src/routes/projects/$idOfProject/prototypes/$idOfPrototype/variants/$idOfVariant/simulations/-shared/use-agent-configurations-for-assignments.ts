import { useQuery } from "@tanstack/react-query";

import type { LudiiRegisteredAgent_Serialize } from "@/shared/api/generated/simulations/commands";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";

interface ModelOfAgentConfigurationsForAssignments {
  agentConfigurations: readonly LudiiRegisteredAgent_Serialize[];
  canEditCustomAgentLimits: boolean;
  errorOfAgentConfigurations: Error | null;
  isLoadingAgentConfigurations: boolean;
  refreshErrorOfAgentConfigurations: Error | null;
  retryAgentConfigurations: () => Promise<void>;
}

const getUniqueRegisteredAgentNames = (registeredAgentNames: readonly string[]): string[] =>
  [...new Set(registeredAgentNames.filter((name) => name.trim().length > EMPTY))].sort();

const useAgentConfigurationsForAssignments = (
  idOfVariant: string,
  selectedRegisteredAgentNames: readonly string[],
): ModelOfAgentConfigurationsForAssignments => {
  const uniqueRegisteredAgentNames = getUniqueRegisteredAgentNames(selectedRegisteredAgentNames);
  const agentConfigurationsQuery = useQuery({
    ...queriesOfSimulation.agentConfigurations(idOfVariant, uniqueRegisteredAgentNames),
    enabled: uniqueRegisteredAgentNames.length > EMPTY,
  });
  const stateOfAgentConfigurations = stateOfQuery(agentConfigurationsQuery);
  const agentConfigurationsView = (() => {
    switch (stateOfAgentConfigurations.kind) {
      case "data":
        return {
          agentConfigurations: stateOfAgentConfigurations.data,
          canEditCustomAgentLimits: typeof stateOfAgentConfigurations.refreshError === "undefined",
          errorOfAgentConfigurations: null,
          isLoadingAgentConfigurations: false,
          refreshErrorOfAgentConfigurations: stateOfAgentConfigurations.refreshError ?? null,
        };

      case "error":
        return {
          agentConfigurations: [],
          canEditCustomAgentLimits: false,
          errorOfAgentConfigurations: stateOfAgentConfigurations.error,
          isLoadingAgentConfigurations: false,
          refreshErrorOfAgentConfigurations: null,
        };

      case "loading":
        return {
          agentConfigurations: [],
          canEditCustomAgentLimits: false,
          errorOfAgentConfigurations: null,
          isLoadingAgentConfigurations: true,
          refreshErrorOfAgentConfigurations: null,
        };

      case "idle":
        // No agent-configuration request is needed until at least one agent is selected.
        return {
          agentConfigurations: [],
          canEditCustomAgentLimits: false,
          errorOfAgentConfigurations: null,
          isLoadingAgentConfigurations: false,
          refreshErrorOfAgentConfigurations: null,
        };

      default: {
        const unhandledState: never = stateOfAgentConfigurations;
        throw new Error("Unsupported query state.", { cause: unhandledState });
      }
    }
  })();

  const retryAgentConfigurations = async (): Promise<void> => {
    await agentConfigurationsQuery.refetch({ throwOnError: true });
  };

  return {
    ...agentConfigurationsView,
    retryAgentConfigurations,
  };
};

export { getUniqueRegisteredAgentNames, useAgentConfigurationsForAssignments };
export type { ModelOfAgentConfigurationsForAssignments };
