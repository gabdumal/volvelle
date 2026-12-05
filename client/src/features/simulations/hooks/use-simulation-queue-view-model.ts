import { useQuery } from "@tanstack/react-query";

import {
  queriesOfSimulation,
  shouldPollSimulation,
} from "@/features/simulations/data-access/queries-of-simulation";
import { percentageOfTotal } from "@/features/simulations/model/utilities-of-simulation";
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

  const retryActiveSimulation = async (): Promise<void> => {
    await activeSimulationQuery.refetch({ throwOnError: true });
  };
  const retryActiveSimulationSummary = async (): Promise<void> => {
    await activeSimulationSummaryQuery.refetch({ throwOnError: true });
  };

  const retryQueue = async (): Promise<void> => {
    await Promise.all([
      queueStatusQuery.refetch({ throwOnError: true }),
      queueQuery.refetch({ throwOnError: true }),
      ...(idOfActiveSimulation === null
        ? []
        : [
            activeSimulationQuery.refetch({ throwOnError: true }),
            activeSimulationSummaryQuery.refetch({ throwOnError: true }),
          ]),
    ]);
  };

  return {
    activeSimulation,
    countOfLeasedWorkers,
    countOfQueuedSimulations:
      queueQuery.data?.length ?? queueStatusQuery.data?.countOfQueuedSimulations ?? EMPTY,
    errorOfActiveSimulation: activeSimulationQuery.error,
    errorOfActiveSimulationSummary: activeSimulationSummaryQuery.error,
    errorOfQueueStatus: queueStatusQuery.error,
    errorOfQueuedSimulations: queueQuery.error,
    hasQueueStatusData: typeof queueStatusQuery.data !== "undefined",
    hasQueuedSimulations: queuedSimulations.length > EMPTY,
    hasQueuedSimulationsData: typeof queueQuery.data !== "undefined",
    idOfActiveSimulation,
    isActiveSimulationPending: activeSimulationQuery.isPending && idOfActiveSimulation !== null,
    isActiveSimulationSummaryPending: activeSimulationSummaryQuery.isPending,
    isQueueStatusPending: queueStatusQuery.isPending,
    isQueuedSimulationsPending: queueQuery.isPending,
    percentageOfWorkerPoolInUse: percentageOfTotal(countOfLeasedWorkers, workerPoolCapacity),
    queuedSimulations,
    retryActiveSimulation,
    retryActiveSimulationSummary,
    retryQueue,
    summaryOfActiveSimulation: activeSimulationSummaryQuery.data,
    workerPoolCapacity,
  };
};

export { useSimulationQueueViewModel };
