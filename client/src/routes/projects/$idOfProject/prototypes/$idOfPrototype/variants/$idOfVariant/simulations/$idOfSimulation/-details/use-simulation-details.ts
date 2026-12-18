import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";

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
  const summaryQuery = useQuery(queriesOfSimulation.summary(simulation.id));
  const trialsQuery = useInfiniteQuery(queriesOfSimulation.trials(simulation.id));
  const loadMoreTrials = async (): Promise<void> => {
    await trialsQuery.fetchNextPage({ throwOnError: true });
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
    if (trialsQuery.isFetchNextPageError && trialsQuery.hasNextPage) {
      await trialsQuery.fetchNextPage({ throwOnError: true });
      return;
    }
    await trialsQuery.refetch({ throwOnError: true });
  };

  return {
    errorOfLifecycleAction,
    errorOfLoadingMoreTrials: trialsQuery.isFetchNextPageError ? trialsQuery.error : null,
    handleCancel: () => {
      executeLifecycleAction(cancelMutation);
    },
    handlePause: () => {
      executeLifecycleAction(pauseMutation);
    },
    handleResume: () => {
      executeLifecycleAction(resumeMutation);
    },
    hasMoreTrials: trialsQuery.hasNextPage,
    isLoadingMoreTrials: trialsQuery.isFetchingNextPage,
    isPendingMutation,
    loadMoreTrials,
    retrySummary,
    retryTrials,
    stateOfSummary: stateOfQuery(summaryQuery),
    stateOfTrials: stateOfQuery({
      data: trialsQuery.data?.pages.flatMap((page) => page.items),
      error: trialsQuery.isFetchNextPageError ? null : trialsQuery.error,
      isLoading: trialsQuery.isLoading,
    }),
  };
};

export { useSimulationDetails };
