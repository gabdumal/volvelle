import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";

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

type ActionOfLifecycle = "Force stop" | "Pause" | "Resume" | "Stop";

interface ErrorOfLifecycleAction {
  action: ActionOfLifecycle;
  error: Error;
  idOfSimulation: string;
  statusOfSimulation: ResponseOfSimulationDetails["status"];
}

const useSimulationDetails = (simulation: ResponseOfSimulationDetails) => {
  const isPolling = shouldPollSimulation(simulation);
  const queryClient = useQueryClient();
  const summaryQuery = useQuery(queriesOfSimulation.summary(simulation.id, isPolling));
  const trialsQuery = useQuery(queriesOfSimulation.trials(simulation.id, isPolling));
  const previousStateOfPolling = useRef<StateOfPolling>({
    idOfSimulation: simulation.id,
    isPolling,
  });
  const [recordedErrorOfLifecycleAction, setRecordedErrorOfLifecycleAction] =
    useState<ErrorOfLifecycleAction | null>(null);
  const errorOfLifecycleAction =
    recordedErrorOfLifecycleAction !== null &&
    recordedErrorOfLifecycleAction.idOfSimulation === simulation.id &&
    recordedErrorOfLifecycleAction.statusOfSimulation === simulation.status
      ? recordedErrorOfLifecycleAction
      : null;
  const createLifecycleErrorHandler =
    (action: ActionOfLifecycle) =>
    (error: Error): void => {
      setRecordedErrorOfLifecycleAction({
        action,
        error,
        idOfSimulation: simulation.id,
        statusOfSimulation: simulation.status,
      });
    };
  const pauseMutation = useLifecycleMutationOfSimulation(
    "pause",
    simulation.id,
    createLifecycleErrorHandler("Pause"),
  );
  const resumeMutation = useLifecycleMutationOfSimulation(
    "resume",
    simulation.id,
    createLifecycleErrorHandler("Resume"),
  );
  const stopMutation = useLifecycleMutationOfSimulation(
    "stop",
    simulation.id,
    createLifecycleErrorHandler("Stop"),
  );
  const forceStopMutation = useLifecycleMutationOfSimulation(
    "cancel",
    simulation.id,
    createLifecycleErrorHandler("Force stop"),
  );

  const isPendingMutation =
    pauseMutation.isPending ||
    resumeMutation.isPending ||
    stopMutation.isPending ||
    forceStopMutation.isPending;
  const executeLifecycleAction = (mutation: typeof pauseMutation): void => {
    setRecordedErrorOfLifecycleAction(null);
    mutation.mutate();
  };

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
    errorOfLifecycleAction,
    handleForceStop: () => {
      executeLifecycleAction(forceStopMutation);
    },
    handlePause: () => {
      executeLifecycleAction(pauseMutation);
    },
    handleResume: () => {
      executeLifecycleAction(resumeMutation);
    },
    handleStop: () => {
      executeLifecycleAction(stopMutation);
    },
    isPendingMutation,
    retrySummary,
    retryTrials,
    stateOfSummary: stateOfQuery(summaryQuery),
    stateOfTrials: stateOfQuery(trialsQuery),
  };
};

export { useSimulationDetails };
