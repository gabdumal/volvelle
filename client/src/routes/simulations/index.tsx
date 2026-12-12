import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { Page } from "@/shared/components/layout/page";
import { stateOfQuery } from "@/shared/query/state-of-query";

import { SectionOfActiveSimulation } from "./-sections/section-of-active-simulation";
import { SectionOfWaitingQueue } from "./-sections/section-of-waiting-queue";
import { SectionOfWorkerPoolUtilization } from "./-sections/section-of-worker-pool-utilization";

const OverviewOfSimulationQueue = () => {
  const queryOfQueueStatus = useQuery(queriesOfSimulation.queueStatus());
  const stateOfQueueStatus = stateOfQuery(queryOfQueueStatus);
  const queryOfQueue = useQuery(queriesOfSimulation.queue());
  const stateOfQueue = stateOfQuery(queryOfQueue);

  const retryQueueStatus = async (): Promise<void> => {
    await queryOfQueueStatus.refetch({ throwOnError: true });
  };
  const retryQueue = async (): Promise<void> => {
    await queryOfQueue.refetch({ throwOnError: true });
  };

  const countOfQueuedSimulations = (() => {
    switch (stateOfQueue.kind) {
      case "data":
        return stateOfQueue.data.length;

      case "error":
      case "loading":
        switch (stateOfQueueStatus.kind) {
          case "data":
            return stateOfQueueStatus.data.countOfQueuedSimulations;

          case "error":
          case "loading":
            return null;

          case "idle":
          default:
            throw new Error("Unexpected queue-status query state.", { cause: stateOfQueueStatus });
        }

      case "idle":
      default:
        throw new Error("Unexpected waiting-queue query state.", { cause: stateOfQueue });
    }
  })();

  return (
    <>
      <SectionOfWorkerPoolUtilization
        onRetry={retryQueueStatus}
        stateOfQueueStatus={stateOfQueueStatus}
      />

      <SectionOfActiveSimulation
        onRetryQueueStatus={retryQueueStatus}
        stateOfQueueStatus={stateOfQueueStatus}
      />

      <SectionOfWaitingQueue
        countOfQueuedSimulations={countOfQueuedSimulations}
        onRetry={retryQueue}
        stateOfQueue={stateOfQueue}
      />
    </>
  );
};

const PageToViewSimulationQueue = () => (
  <Page
    subtitle="Simulations execute in FIFO order. One simulation runs at a time, while its trials use the
      available worker pool."
    title="Simulation queue"
    width="full"
  >
    <OverviewOfSimulationQueue />
  </Page>
);

const Route = createFileRoute("/simulations/")({
  component: PageToViewSimulationQueue,
});

export { Route };
