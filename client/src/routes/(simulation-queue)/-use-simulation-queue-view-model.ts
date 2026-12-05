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
  const queueStatus = queueStatusQuery.error === null ? (queueStatusQuery.data ?? null) : null;
  const hasQueueStatusData = queueStatus !== null;
  const idOfActiveSimulation = queueStatus?.idOfActiveSimulation ?? null;
  const activeSimulationQuery = useQuery({
    ...queriesOfSimulation.detail(idOfActiveSimulation ?? ""),
    enabled: idOfActiveSimulation !== null,
  });
  const activeSimulation =
    activeSimulationQuery.error === null ? (activeSimulationQuery.data ?? null) : null;
  const activeSimulationSummaryQuery = useQuery({
    ...queriesOfSimulation.summary(
      idOfActiveSimulation ?? "",
      shouldPollSimulation(activeSimulation ?? null),
    ),
    enabled: idOfActiveSimulation !== null && activeSimulation !== null,
  });
  const summaryOfActiveSimulation =
    activeSimulationSummaryQuery.error === null
      ? (activeSimulationSummaryQuery.data ?? null)
      : null;
  const queuedSimulations = queueQuery.error === null ? (queueQuery.data ?? []) : [];
  const hasQueuedSimulationsData =
    queueQuery.error === null && typeof queueQuery.data !== "undefined";
  const workerPoolCapacity = queueStatus?.workerPoolCapacity ?? EMPTY;
  const countOfLeasedWorkers = Math.min(
    queueStatus?.countOfLeasedWorkers ?? EMPTY,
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
    countOfQueuedSimulations: hasQueuedSimulationsData
      ? queuedSimulations.length
      : (queueStatus?.countOfQueuedSimulations ?? EMPTY),
    errorOfActiveSimulation: activeSimulationQuery.error,
    errorOfActiveSimulationSummary: activeSimulationSummaryQuery.error,
    errorOfQueueStatus: queueStatusQuery.error,
    errorOfQueuedSimulations: queueQuery.error,
    hasQueueStatusData,
    hasQueuedSimulations: queuedSimulations.length > EMPTY,
    hasQueuedSimulationsData,
    idOfActiveSimulation,
    isActiveSimulationPending: activeSimulationQuery.isPending && idOfActiveSimulation !== null,
    isActiveSimulationSummaryPending:
      activeSimulationSummaryQuery.isPending && activeSimulation !== null,
    isQueueStatusPending: queueStatusQuery.isPending,
    isQueuedSimulationsPending: queueQuery.isPending,
    percentageOfWorkerPoolInUse: percentageOfTotal(countOfLeasedWorkers, workerPoolCapacity),
    queuedSimulations,
    retryActiveSimulation,
    retryActiveSimulationSummary,
    retryQueue,
    summaryOfActiveSimulation,
    workerPoolCapacity,
  };
};

export { useSimulationQueueViewModel };
