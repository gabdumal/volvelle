import { useQuery } from "@tanstack/react-query";

import type { LudiiRegisteredAgent_Serialize } from "@/shared/api/generated/simulations/commands";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { EMPTY } from "@/shared/lib/utils";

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
  const agentConfigurations = agentConfigurationsQuery.data ?? [];
  const hasAgentConfigurationData = typeof agentConfigurationsQuery.data !== "undefined";
  const errorOfAgentConfigurations =
    !hasAgentConfigurationData && agentConfigurationsQuery.isError
      ? agentConfigurationsQuery.error
      : null;
  const refreshErrorOfAgentConfigurations = agentConfigurationsQuery.isRefetchError
    ? agentConfigurationsQuery.error
    : null;
  const agentConfigurationsView = {
    agentConfigurations,
    canEditCustomAgentLimits: hasAgentConfigurationData && !agentConfigurationsQuery.isError,
    errorOfAgentConfigurations,
    isLoadingAgentConfigurations:
      uniqueRegisteredAgentNames.length > EMPTY && agentConfigurationsQuery.isLoading,
    refreshErrorOfAgentConfigurations,
  };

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
