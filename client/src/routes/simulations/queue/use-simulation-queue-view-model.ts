import { useQuery } from "@tanstack/react-query";

import {
  queriesOfSimulation,
  shouldPollSimulation,
} from "@/features/simulations/data-access/queries-of-simulation";
import { percentageOfTotal } from "@/features/simulations/model/utilities-of-simulation";
import { EMPTY } from "@/shared/lib/utils";
import { type StateOfQuery, stateOfQuery } from "@/shared/query/state-of-query";

interface ViewOfQueryState<TData> {
  data: TData | null;
  error: Error | null;
  hasData: boolean;
  isLoading: boolean;
  refreshError: Error | null;
}

const viewOfQueryState = <TData>(state: StateOfQuery<TData>): ViewOfQueryState<TData> =>
  (() => {
    switch (state.kind) {
      case "data":
        return {
          data: state.data,
          error: null,
          hasData: true,
          isLoading: false,
          refreshError: state.refreshError ?? null,
        };

      case "error":
        return {
          data: null,
          error: state.error,
          hasData: false,
          isLoading: false,
          refreshError: null,
        };

      case "loading":
        return {
          data: null,
          error: null,
          hasData: false,
          isLoading: true,
          refreshError: null,
        };

      case "idle":
        return {
          data: null,
          error: null,
          hasData: false,
          isLoading: false,
          refreshError: null,
        };

      default: {
        const unhandledState: never = state;
        throw new Error("Unsupported query state.", { cause: unhandledState });
      }
    }
  })();

const useSimulationQueueViewModel = () => {
  const queueStatusQuery = useQuery(queriesOfSimulation.queueStatus());
  const queueQuery = useQuery(queriesOfSimulation.queue());
  const stateOfQueueStatus = stateOfQuery(queueStatusQuery);
  const stateOfQueue = stateOfQuery(queueQuery);
  const viewOfQueueStatus = viewOfQueryState(stateOfQueueStatus);
  const viewOfQueue = viewOfQueryState(stateOfQueue);
  const queueStatus = viewOfQueueStatus.data;
  const queuedSimulations = viewOfQueue.data ?? [];
  const hasQueueStatusData = viewOfQueueStatus.hasData;
  const hasQueuedSimulationsData = viewOfQueue.hasData;
  const idOfActiveSimulation = queueStatus?.idOfActiveSimulation ?? null;
  const activeSimulationQuery = useQuery({
    ...queriesOfSimulation.detail(idOfActiveSimulation ?? ""),
    enabled: idOfActiveSimulation !== null,
  });
  const stateOfActiveSimulation = stateOfQuery(activeSimulationQuery);
  const viewOfActiveSimulation = viewOfQueryState(stateOfActiveSimulation);
  const activeSimulation = viewOfActiveSimulation.data;
  const activeSimulationSummaryQuery = useQuery({
    ...queriesOfSimulation.summary(
      idOfActiveSimulation ?? "",
      shouldPollSimulation(activeSimulation),
    ),
    enabled: idOfActiveSimulation !== null && activeSimulation !== null,
  });
  const stateOfActiveSimulationSummary = stateOfQuery(activeSimulationSummaryQuery);
  const viewOfActiveSimulationSummary = viewOfQueryState(stateOfActiveSimulationSummary);
  const summaryOfActiveSimulation = viewOfActiveSimulationSummary.data;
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
    errorOfActiveSimulation: viewOfActiveSimulation.error,
    errorOfActiveSimulationSummary: viewOfActiveSimulationSummary.error,
    errorOfQueueStatus: viewOfQueueStatus.error,
    errorOfQueuedSimulations: viewOfQueue.error,
    hasQueueStatusData,
    hasQueuedSimulations: queuedSimulations.length > EMPTY,
    hasQueuedSimulationsData,
    idOfActiveSimulation,
    isActiveSimulationPending:
      viewOfActiveSimulation.isLoading && idOfActiveSimulation !== null,
    isActiveSimulationSummaryPending:
      viewOfActiveSimulationSummary.isLoading && activeSimulation !== null,
    isQueueStatusPending: viewOfQueueStatus.isLoading,
    isQueuedSimulationsPending: viewOfQueue.isLoading,
    percentageOfWorkerPoolInUse: percentageOfTotal(countOfLeasedWorkers, workerPoolCapacity),
    queuedSimulations,
    refreshErrorOfActiveSimulation: viewOfActiveSimulation.refreshError,
    refreshErrorOfActiveSimulationSummary: viewOfActiveSimulationSummary.refreshError,
    refreshErrorOfQueueStatus: viewOfQueueStatus.refreshError,
    refreshErrorOfQueuedSimulations: viewOfQueue.refreshError,
    retryActiveSimulation,
    retryActiveSimulationSummary,
    retryQueue,
    summaryOfActiveSimulation,
    workerPoolCapacity,
  };
};

export { useSimulationQueueViewModel };
