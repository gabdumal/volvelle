import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { useLifecycleMutationOfSimulation } from "@/features/simulations/data-access/mutations-of-simulation";
import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { stateOfQuery } from "@/shared/query/state-of-query";

type ActionOfLifecycle = "Cancel" | "Pause" | "Resume";

interface ErrorOfLifecycleAction {
  action: ActionOfLifecycle;
  error: Error;
  idOfSimulation: string;
  statusOfSimulation: ResponseOfSimulationDetails["status"];
}

const useSimulationDetails = (simulation: ResponseOfSimulationDetails) => {
  const queryClient = useQueryClient();
  const summaryQuery = useQuery(queriesOfSimulation.summary(simulation.id));
  const trialsQuery = useQuery(queriesOfSimulation.trials(simulation.id));
  const [isLoadingMoreTrials, setIsLoadingMoreTrials] = useState(false);
  const [errorOfLoadingMoreTrials, setErrorOfLoadingMoreTrials] = useState<Error | null>(null);

  const loadMoreTrials = async (): Promise<void> => {
    const nextOffset = trialsQuery.data?.nextOffset;
    if (nextOffset === null || typeof nextOffset === "undefined" || isLoadingMoreTrials) {
      return;
    }

    setIsLoadingMoreTrials(true);
    setErrorOfLoadingMoreTrials(null);
    try {
      const nextPage = await apiOfSimulation.listTrials(simulation.id, nextOffset);
      queryClient.setQueryData(queriesOfSimulation.trials(simulation.id).queryKey, (previous) => ({
        items: [...(previous?.items ?? []), ...nextPage.items],
        nextOffset: nextPage.nextOffset,
      }));
    } catch (error) {
      setErrorOfLoadingMoreTrials(
        error instanceof Error ? error : new Error("Could not load more Trial records."),
      );
    }
    setIsLoadingMoreTrials(false);
  };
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

  const retrySummary = async (): Promise<void> => {
    await summaryQuery.refetch({ throwOnError: true });
  };
  const retryTrials = async (): Promise<void> => {
    await trialsQuery.refetch({ throwOnError: true });
  };

  return {
    errorOfLifecycleAction,
    errorOfLoadingMoreTrials,
    handleCancel: () => {
      executeLifecycleAction(cancelMutation);
    },
    handlePause: () => {
      executeLifecycleAction(pauseMutation);
    },
    handleResume: () => {
      executeLifecycleAction(resumeMutation);
    },
    isLoadingMoreTrials,
    isPendingMutation,
    loadMoreTrials,
    retrySummary,
    retryTrials,
    stateOfSummary: stateOfQuery(summaryQuery),
    stateOfTrials: stateOfQuery(trialsQuery),
  };
};

export { useSimulationDetails };
