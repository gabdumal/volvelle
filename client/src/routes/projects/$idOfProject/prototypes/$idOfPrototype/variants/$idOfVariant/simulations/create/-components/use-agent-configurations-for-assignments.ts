import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import type { DtoOfLudiiRegisteredAgent } from "@/shared/api/generated/simulations/commands";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { getMessageOfError } from "@/shared/lib/errors";
import { EMPTY } from "@/shared/lib/utils";

interface ModelOfAgentConfigurationsForAssignments {
  agentConfigurations: readonly DtoOfLudiiRegisteredAgent[];
  errorOfAgentConfigurations: string | null;
  handleAgentSelected: (numberOfPlayer: number, registeredName: string) => void;
  registeredNamesOfAgentsBeingInspected: readonly string[];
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

  const handleAgentSelected = (numberOfPlayer: number, registeredName: string): void => {
    setRegisteredNamesByPlayer((current) => ({ ...current, [numberOfPlayer]: registeredName }));
  };

  return {
    agentConfigurations:
      agentConfigurationsQuery.error === null ? (agentConfigurationsQuery.data ?? []) : [],
    errorOfAgentConfigurations: agentConfigurationsQuery.isError
      ? getMessageOfError(agentConfigurationsQuery.error, "Agent configuration is unavailable.")
      : null,
    handleAgentSelected,
    registeredNamesOfAgentsBeingInspected: agentConfigurationsQuery.isPending
      ? registeredNamesOfSelectedAgents
      : [],
  };
};

export { useAgentConfigurationsForAssignments };
export type { ModelOfAgentConfigurationsForAssignments };
