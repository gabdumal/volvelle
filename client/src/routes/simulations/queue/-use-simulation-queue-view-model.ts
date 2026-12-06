import { useQuery } from "@tanstack/react-query";

import {
  queriesOfSimulation,
  shouldPollSimulation,
} from "@/features/simulations/data-access/queries-of-simulation";
import { percentageOfTotal } from "@/features/simulations/model/utilities-of-simulation";
import { EMPTY } from "@/shared/lib/utils";
import { type StateOfQuery, stateOfQuery } from "@/shared/query/state-of-query";

const errorOfQueryState = (state: StateOfQuery<unknown>): Error | null =>
  state.kind === "error" ? state.error : null;

const refreshErrorOfQueryState = (state: StateOfQuery<unknown>): Error | null =>
  state.kind === "data" ? (state.refreshError ?? null) : null;

const useSimulationQueueViewModel = () => {
  const queueStatusQuery = useQuery(queriesOfSimulation.queueStatus());
  const queueQuery = useQuery(queriesOfSimulation.queue());
  const stateOfQueueStatus = stateOfQuery(queueStatusQuery);
  const stateOfQueue = stateOfQuery(queueQuery);
  const queueStatus = stateOfQueueStatus.kind === "data" ? stateOfQueueStatus.data : null;
  const queuedSimulations = stateOfQueue.kind === "data" ? stateOfQueue.data : [];
  const hasQueueStatusData = stateOfQueueStatus.kind === "data";
  const hasQueuedSimulationsData = stateOfQueue.kind === "data";
  const idOfActiveSimulation = queueStatus?.idOfActiveSimulation ?? null;
  const activeSimulationQuery = useQuery({
    ...queriesOfSimulation.detail(idOfActiveSimulation ?? ""),
    enabled: idOfActiveSimulation !== null,
  });
  const stateOfActiveSimulation = stateOfQuery(activeSimulationQuery);
  const activeSimulation =
    stateOfActiveSimulation.kind === "data" ? stateOfActiveSimulation.data : null;
  const activeSimulationSummaryQuery = useQuery({
    ...queriesOfSimulation.summary(
      idOfActiveSimulation ?? "",
      shouldPollSimulation(activeSimulation),
    ),
    enabled: idOfActiveSimulation !== null && activeSimulation !== null,
  });
  const stateOfActiveSimulationSummary = stateOfQuery(activeSimulationSummaryQuery);
  const summaryOfActiveSimulation =
    stateOfActiveSimulationSummary.kind === "data" ? stateOfActiveSimulationSummary.data : null;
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
    errorOfActiveSimulation: errorOfQueryState(stateOfActiveSimulation),
    errorOfActiveSimulationSummary: errorOfQueryState(stateOfActiveSimulationSummary),
    errorOfQueueStatus: errorOfQueryState(stateOfQueueStatus),
    errorOfQueuedSimulations: errorOfQueryState(stateOfQueue),
    hasQueueStatusData,
    hasQueuedSimulations: queuedSimulations.length > EMPTY,
    hasQueuedSimulationsData,
    idOfActiveSimulation,
    isActiveSimulationPending:
      stateOfActiveSimulation.kind === "loading" && idOfActiveSimulation !== null,
    isActiveSimulationSummaryPending:
      stateOfActiveSimulationSummary.kind === "loading" && activeSimulation !== null,
    isQueueStatusPending: stateOfQueueStatus.kind === "loading",
    isQueuedSimulationsPending: stateOfQueue.kind === "loading",
    percentageOfWorkerPoolInUse: percentageOfTotal(countOfLeasedWorkers, workerPoolCapacity),
    queuedSimulations,
    refreshErrorOfActiveSimulation: refreshErrorOfQueryState(stateOfActiveSimulation),
    refreshErrorOfActiveSimulationSummary: refreshErrorOfQueryState(stateOfActiveSimulationSummary),
    refreshErrorOfQueueStatus: refreshErrorOfQueryState(stateOfQueueStatus),
    refreshErrorOfQueuedSimulations: refreshErrorOfQueryState(stateOfQueue),
    retryActiveSimulation,
    retryActiveSimulationSummary,
    retryQueue,
    summaryOfActiveSimulation,
    workerPoolCapacity,
  };
};

export { useSimulationQueueViewModel };
