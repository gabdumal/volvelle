import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { useLifecycleMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import {
  keysOfSimulation,
  queriesOfSimulation,
  shouldPollSimulation,
} from "@/features/simulations/data-access/queries-of-simulation";
import { stateOfQuery } from "@/shared/query/state-of-query";

interface StateOfPolling {
  idOfSimulation: string;
  isPolling: boolean;
}

const useSimulationDetails = (simulation: DtoOfSimulation) => {
  const isPolling = shouldPollSimulation(simulation);
  const queryClient = useQueryClient();
  const summaryQuery = useQuery(queriesOfSimulation.summary(simulation.id, isPolling));
  const trialsQuery = useQuery(queriesOfSimulation.trials(simulation.id, isPolling));
  const pauseMutation = useLifecycleMutationOfSimulation("pause", simulation.id);
  const resumeMutation = useLifecycleMutationOfSimulation("resume", simulation.id);
  const stopMutation = useLifecycleMutationOfSimulation("stop", simulation.id);
  const forceStopMutation = useLifecycleMutationOfSimulation("cancel", simulation.id);
  const previousStateOfPolling = useRef<StateOfPolling>({
    idOfSimulation: simulation.id,
    isPolling,
  });
  const isPendingMutation =
    pauseMutation.isPending ||
    resumeMutation.isPending ||
    stopMutation.isPending ||
    forceStopMutation.isPending;
  const errorOfMutation =
    pauseMutation.error ?? resumeMutation.error ?? stopMutation.error ?? forceStopMutation.error;

  useEffect(() => {
    const previousState = previousStateOfPolling.current;
    if (previousState.idOfSimulation === simulation.id && previousState.isPolling && !isPolling) {
      // Summary and trial polling can stop on different ticks. Refresh both after the
      // simulation leaves an active state so the terminal progress and history are complete.
      Promise.all([
        queryClient.refetchQueries({
          exact: true,
          queryKey: keysOfSimulation.summary(simulation.id),
        }),
        queryClient.refetchQueries({
          exact: true,
          queryKey: keysOfSimulation.trials(simulation.id),
        }),
      ]).catch(() => {
        // The queries retain their own error states if the final refresh fails.
      });
    }

    previousStateOfPolling.current = { idOfSimulation: simulation.id, isPolling };
  }, [isPolling, queryClient, simulation.id]);

  const retrySummary = async (): Promise<void> => {
    await summaryQuery.refetch({ throwOnError: true });
  };
  const retryTrials = async (): Promise<void> => {
    await trialsQuery.refetch({ throwOnError: true });
  };

  return {
    errorOfMutation,
    handleForceStop: () => {
      forceStopMutation.mutate();
    },
    handlePause: () => {
      pauseMutation.mutate();
    },
    handleResume: () => {
      resumeMutation.mutate();
    },
    handleStop: () => {
      stopMutation.mutate();
    },
    isPendingMutation,
    retrySummary,
    retryTrials,
    stateOfSummary: stateOfQuery(summaryQuery),
    stateOfTrials: stateOfQuery(trialsQuery),
  };
};

export { useSimulationDetails };
