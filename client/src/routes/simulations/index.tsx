import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import {
  MILLISECONDS_BETWEEN_QUEUE_STATUS_REFRESHES,
  queriesOfSimulation,
} from "@/features/simulations/data-access/queries-of-simulation";
import { Page } from "@/shared/components/layout/page";

import { SectionOfActiveSimulation } from "./-sections/section-of-active-simulation";
import { SectionOfUsage } from "./-sections/section-of-usage";
import { SectionOfWaitingQueue } from "./-sections/section-of-waiting-queue";

const OverviewOfSimulationQueue = () => {
  const queryOfQueueStatus = useSuspenseQuery({
    ...queriesOfSimulation.queueStatus(),
    refetchInterval: (query) =>
      query.state.data?.idOfActiveSimulation === null
        ? false
        : MILLISECONDS_BETWEEN_QUEUE_STATUS_REFRESHES,
  });
  const queryOfQueue = useSuspenseQuery(queriesOfSimulation.queue());

  return (
    <>
      <SectionOfUsage
        onRetry={async () => {
          await queryOfQueueStatus.refetch({ throwOnError: true });
        }}
        queueStatus={queryOfQueueStatus.data}
        refreshError={queryOfQueueStatus.isError ? queryOfQueueStatus.error : null}
      />
      <SectionOfActiveSimulation
        idOfActiveSimulation={queryOfQueueStatus.data.idOfActiveSimulation}
      />
      <SectionOfWaitingQueue
        onRetry={async () => {
          await queryOfQueue.refetch({ throwOnError: true });
        }}
        queue={queryOfQueue.data}
        refreshError={queryOfQueue.isError ? queryOfQueue.error : null}
      />
    </>
  );
};

const PageToViewSimulationQueue = () => (
  <Page
    subtitle="Simulations execute in FIFO order. One simulation runs at a time, while its trials use the
      CPU-limited trial concurrency."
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
