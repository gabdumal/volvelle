import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";

import { useLifecycleMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { isActiveStatusOfSimulation } from "@/features/simulations/model/status-of-simulation";

type ActionOfLifecycle = "Cancel" | "Pause" | "Resume";

interface ErrorOfLifecycleAction {
  action: ActionOfLifecycle;
  error: Error;
  idOfSimulation: string;
  statusOfSimulation: ResponseOfSimulationDetails["status"];
}

const useSimulationDetails = (simulation: ResponseOfSimulationDetails) => {
  const isActive = isActiveStatusOfSimulation(simulation.status);
  const progressQuery = useQuery({
    ...queriesOfSimulation.progress(simulation.id),
    enabled: isActive,
  });
  const summaryQuery = useQuery({
    ...queriesOfSimulation.summary(simulation.id),
    enabled: !isActive,
  });
  const trialsQuery = useQuery({
    ...queriesOfSimulation.trials(simulation.id),
    enabled: !isActive,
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
  const cancelMutation = useLifecycleMutationOfSimulation(
    "cancel",
    simulation.id,
    createLifecycleErrorHandler("Cancel"),
  );

  const isPendingMutation =
    pauseMutation.isPending || resumeMutation.isPending || cancelMutation.isPending;
  const executeLifecycleAction = (mutation: typeof pauseMutation): void => {
    setRecordedErrorOfLifecycleAction(null);
    mutation.mutate();
  };

  const retryProgress = async (): Promise<void> => {
    await (isActive ? progressQuery : summaryQuery).refetch({ throwOnError: true });
  };
  const retrySummary = async (): Promise<void> => {
    await summaryQuery.refetch({ throwOnError: true });
  };
  const retryTrials = async (): Promise<void> => {
    await trialsQuery.refetch({ throwOnError: true });
  };

  return {
    errorOfLifecycleAction,
    handleCancel: () => {
      executeLifecycleAction(cancelMutation);
    },
    handlePause: () => {
      executeLifecycleAction(pauseMutation);
    },
    handleResume: () => {
      executeLifecycleAction(resumeMutation);
    },
    isPendingMutation,
    progressQuery,
    retryProgress,
    retrySummary,
    retryTrials,
    summaryQuery,
    trialsQuery,
  };
};

export { useSimulationDetails };
