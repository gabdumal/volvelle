import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import type { DtoOfLudiiRegisteredAgent } from "@/shared/api/generated/simulations/commands";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";

interface ModelOfAgentConfigurationsForAssignments {
  agentConfigurations: readonly DtoOfLudiiRegisteredAgent[];
  errorOfAgentConfigurations: Error | null;
  handleAgentSelected: (numberOfPlayer: number, registeredName: string) => void;
  refreshErrorOfAgentConfigurations: Error | null;
  registeredNamesOfAgentsBeingInspected: readonly string[];
  retryAgentConfigurations: () => Promise<void>;
}

const useAgentConfigurationsForAssignments = (
  idOfVariant: string,
): ModelOfAgentConfigurationsForAssignments => {
  const [registeredNamesByPlayer, setRegisteredNamesByPlayer] = useState<Record<number, string>>(
    {},
  );
  const registeredNamesOfSelectedAgents = [
    ...new Set(
      Object.values(registeredNamesByPlayer).filter(
        (registeredName) => registeredName.length > EMPTY,
      ),
    ),
  ].sort();
  const agentConfigurationsQuery = useQuery({
    ...queriesOfSimulation.configurationsOfAgentsForVariant(
      idOfVariant,
      registeredNamesOfSelectedAgents,
    ),
    enabled: registeredNamesOfSelectedAgents.length > EMPTY,
  });
  const stateOfAgentConfigurations = stateOfQuery(agentConfigurationsQuery);

  const handleAgentSelected = (numberOfPlayer: number, registeredName: string): void => {
    setRegisteredNamesByPlayer((current) => ({ ...current, [numberOfPlayer]: registeredName }));
  };

  const retryAgentConfigurations = async (): Promise<void> => {
    await agentConfigurationsQuery.refetch({ throwOnError: true });
  };

  return {
    agentConfigurations:
      stateOfAgentConfigurations.kind === "data" ? stateOfAgentConfigurations.data : [],
    errorOfAgentConfigurations:
      stateOfAgentConfigurations.kind === "error" ? stateOfAgentConfigurations.error : null,
    handleAgentSelected,
    refreshErrorOfAgentConfigurations:
      stateOfAgentConfigurations.kind === "data"
        ? (stateOfAgentConfigurations.refreshError ?? null)
        : null,
    registeredNamesOfAgentsBeingInspected:
      stateOfAgentConfigurations.kind === "loading" ? registeredNamesOfSelectedAgents : [],
    retryAgentConfigurations,
  };
};

export { useAgentConfigurationsForAssignments };
export type { ModelOfAgentConfigurationsForAssignments };
