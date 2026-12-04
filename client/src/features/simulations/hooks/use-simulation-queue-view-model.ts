import { useQuery } from "@tanstack/react-query";

import {
  queriesOfSimulation,
  shouldPollSimulation,
} from "@/features/simulations/api/queries-of-simulation";
import { percentageOfTotal } from "@/features/simulations/utilities-of-simulation";
import { EMPTY } from "@/shared/lib/utils";

const useSimulationQueueViewModel = () => {
  const queueStatusQuery = useQuery(queriesOfSimulation.queueStatus());
  const queueQuery = useQuery(queriesOfSimulation.queue());
  const idOfActiveSimulation = queueStatusQuery.data?.idOfActiveSimulation ?? null;
  const activeSimulationQuery = useQuery({
    ...queriesOfSimulation.detail(idOfActiveSimulation ?? ""),
    enabled: idOfActiveSimulation !== null,
  });
  const activeSimulation = activeSimulationQuery.data;
  const activeSimulationSummaryQuery = useQuery({
    ...queriesOfSimulation.summary(
      idOfActiveSimulation ?? "",
      shouldPollSimulation(activeSimulation ?? null),
    ),
    enabled: idOfActiveSimulation !== null && typeof activeSimulation !== "undefined",
  });
  const queuedSimulations = queueQuery.data ?? [];
  const workerPoolCapacity = queueStatusQuery.data?.workerPoolCapacity ?? EMPTY;
  const countOfLeasedWorkers = Math.min(
    queueStatusQuery.data?.countOfLeasedWorkers ?? EMPTY,
    workerPoolCapacity,
  );

  const retryQueue = async (): Promise<void> => {
    await Promise.all([
      queueStatusQuery.refetch(),
      queueQuery.refetch(),
      ...(idOfActiveSimulation === null ? [] : [activeSimulationQuery.refetch()]),
    ]);
  };

  return {
    activeSimulation,
    countOfLeasedWorkers,
    countOfQueuedSimulations:
      queueQuery.data?.length ?? queueStatusQuery.data?.countOfQueuedSimulations ?? EMPTY,
    error: queueStatusQuery.error ?? queueQuery.error ?? activeSimulationQuery.error,
    hasQueuedSimulations: queuedSimulations.length > EMPTY,
    idOfActiveSimulation,
    isActiveSimulationPending: activeSimulationQuery.isPending && idOfActiveSimulation !== null,
    isActiveSimulationSummaryError: activeSimulationSummaryQuery.isError,
    isActiveSimulationSummaryPending: activeSimulationSummaryQuery.isPending,
    isQueuePending: queueStatusQuery.isPending || queueQuery.isPending,
    isQueueStatusSuccess: queueStatusQuery.isSuccess,
    isQueuedSimulationsSuccess: queueQuery.isSuccess,
    percentageOfWorkerPoolInUse: percentageOfTotal(countOfLeasedWorkers, workerPoolCapacity),
    queuedSimulations,
    retryQueue,
    summaryOfActiveSimulation: activeSimulationSummaryQuery.data,
    workerPoolCapacity,
  };
};

export { useSimulationQueueViewModel };
