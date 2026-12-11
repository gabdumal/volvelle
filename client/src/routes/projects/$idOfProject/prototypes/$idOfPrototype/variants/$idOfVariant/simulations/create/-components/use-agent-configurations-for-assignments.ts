import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import type { LudiiRegisteredAgent_Serialize } from "@/shared/api/generated/simulations/commands";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { EMPTY } from "@/shared/lib/utils";
import { stateOfQuery } from "@/shared/query/state-of-query";

interface ModelOfAgentConfigurationsForAssignments {
  agentConfigurations: readonly LudiiRegisteredAgent_Serialize[];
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
    ...queriesOfSimulation.agentConfigurations(idOfVariant, registeredNamesOfSelectedAgents),
    enabled: registeredNamesOfSelectedAgents.length > EMPTY,
  });
  const stateOfAgentConfigurations = stateOfQuery(agentConfigurationsQuery);
  const agentConfigurationsView = (() => {
    switch (stateOfAgentConfigurations.kind) {
      case "data":
        return {
          agentConfigurations: stateOfAgentConfigurations.data,
          errorOfAgentConfigurations: null,
          refreshErrorOfAgentConfigurations: stateOfAgentConfigurations.refreshError ?? null,
          registeredNamesOfAgentsBeingInspected: [],
        };

      case "error":
        return {
          agentConfigurations: [],
          errorOfAgentConfigurations: stateOfAgentConfigurations.error,
          refreshErrorOfAgentConfigurations: null,
          registeredNamesOfAgentsBeingInspected: [],
        };

      case "loading":
        return {
          agentConfigurations: [],
          errorOfAgentConfigurations: null,
          refreshErrorOfAgentConfigurations: null,
          registeredNamesOfAgentsBeingInspected: registeredNamesOfSelectedAgents,
        };

      case "idle":
        return {
          agentConfigurations: [],
          errorOfAgentConfigurations: null,
          refreshErrorOfAgentConfigurations: null,
          registeredNamesOfAgentsBeingInspected: [],
        };

      default: {
        const unhandledState: never = stateOfAgentConfigurations;
        throw new Error("Unsupported query state.", { cause: unhandledState });
      }
    }
  })();

  const handleAgentSelected = (numberOfPlayer: number, registeredName: string): void => {
    setRegisteredNamesByPlayer((current) => ({ ...current, [numberOfPlayer]: registeredName }));
  };

  const retryAgentConfigurations = async (): Promise<void> => {
    await agentConfigurationsQuery.refetch({ throwOnError: true });
  };

  return {
    ...agentConfigurationsView,
    handleAgentSelected,
    retryAgentConfigurations,
  };
};

export { useAgentConfigurationsForAssignments };
export type { ModelOfAgentConfigurationsForAssignments };
