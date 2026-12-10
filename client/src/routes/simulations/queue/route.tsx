import type { ReactNode } from "react";

import { IconActivity } from "@tabler/icons-react";
import { createFileRoute } from "@tanstack/react-router";

import type {
  ResponseOfSimulationDetails,
  ResponseOfSimulationSummary,
} from "@/shared/api/generated/simulations/commands";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { DECIMAL_PLACES_FOR_PERCENTAGE } from "@/features/simulations/model/utilities-of-simulation";
import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";
import { ProgressOfSimulation } from "@/features/simulations/views/progress-of-simulation";
import { useSimulationQueueViewModel } from "@/routes/simulations/queue/-use-simulation-queue-view-model";
import { Feedback } from "@/shared/components/feedback/feedback";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { HeadingBlock } from "@/shared/components/layout/heading-block";
import { Page } from "@/shared/components/layout/page";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Progress } from "@/shared/components/ui/progress";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { startQueryWithDevelopmentState } from "@/shared/router/loading-of-entity-with-development-state";

interface PropsOfCardForSimulation {
  actions?: ReactNode;
  children?: ReactNode;
  description?: string;
  heading?: string;
  leading?: ReactNode;
  simulation: ResponseOfSimulationDetails;
}

const CardForSimulation = ({
  actions,
  children,
  description,
  heading,
  leading,
  simulation,
}: PropsOfCardForSimulation) => (
  <Card size="sm">
    {typeof heading === "string" ? (
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle>{heading}</CardTitle>
        <BadgeForSimulationStatus status={simulation.status} />
      </CardHeader>
    ) : null}
    <CardContent className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {leading}
          <div className="min-w-0">
            <p className="truncate font-medium">{simulation.name}</p>
            <p className="text-xs text-muted-foreground">
              {simulation.countOfTrialsRequested.toLocaleString()} trials
              {typeof description === "string" ? ` · ${description}` : ""}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {typeof heading === "undefined" ? (
            <BadgeForSimulationStatus status={simulation.status} />
          ) : null}
          {actions}
        </div>
      </div>
      {children}
    </CardContent>
  </Card>
);

const BlockOfSimulationTrialProgress = ({
  countOfTrialsRequested,
  summary,
}: {
  countOfTrialsRequested: number;
  summary: ResponseOfSimulationSummary;
}) => (
  <div className="flex min-w-0 flex-col gap-2">
    <HeadingBlock level="h3" title="Trial progress" />
    <ProgressOfSimulation countOfTrialsRequested={countOfTrialsRequested} summary={summary} />
  </div>
);

const PLACEHOLDERS_OF_SIMULATION_QUEUE = ["first", "second"] as const;

interface PropsOfSimulationQueryErrorFeedback {
  description: string;
  error: Error | null;
  headingLevel: "h2" | "h3";
  onRetry: () => Promise<void>;
  refreshError: Error | null;
  title: string;
}

const SimulationQueryErrorFeedback = ({
  description,
  error,
  headingLevel,
  onRetry,
  refreshError,
  title,
}: PropsOfSimulationQueryErrorFeedback) => {
  if (error !== null) {
    return (
      <StateOfDataLoadingError
        description={description}
        error={error}
        headingLevel={headingLevel}
        onRetry={onRetry}
        title={title}
      />
    );
  }

  if (refreshError !== null) {
    return (
      <DataRefreshWarning error={refreshError} headingLevel={headingLevel} onRetry={onRetry} />
    );
  }

  return null;
};

const OverviewOfSimulationQueue = () => {
  const {
    activeSimulation,
    countOfLeasedWorkers,
    countOfQueuedSimulations,
    errorOfActiveSimulation,
    errorOfActiveSimulationSummary,
    errorOfQueuedSimulations,
    errorOfQueueStatus,
    hasQueuedSimulations,
    hasQueuedSimulationsData,
    hasQueueStatusData,
    idOfActiveSimulation,
    isActiveSimulationPending,
    isActiveSimulationSummaryPending,
    isQueuedSimulationsPending,
    isQueueStatusPending,
    percentageOfWorkerPoolInUse,
    queuedSimulations,
    refreshErrorOfActiveSimulation,
    refreshErrorOfActiveSimulationSummary,
    refreshErrorOfQueuedSimulations,
    refreshErrorOfQueueStatus,
    retryActiveSimulation,
    retryActiveSimulationSummary,
    retryQueue,
    summaryOfActiveSimulation,
    workerPoolCapacity,
  } = useSimulationQueueViewModel();

  const hasInitialErrorsForBothQueueQueries =
    !hasQueueStatusData &&
    errorOfQueueStatus !== null &&
    !hasQueuedSimulationsData &&
    errorOfQueuedSimulations !== null;

  if (hasInitialErrorsForBothQueueQueries) {
    return (
      <StateOfDataLoadingError
        description="The simulation queue could not be loaded. Check the application status and try again."
        error={errorOfQueueStatus}
        headingLevel="h2"
        onRetry={retryQueue}
        title="Simulation queue could not be loaded"
      />
    );
  }

  return (
    <>
      <SimulationQueryErrorFeedback
        description="Queue status could not be loaded. Check the application status and try again."
        error={errorOfQueueStatus}
        headingLevel="h2"
        onRetry={retryQueue}
        refreshError={refreshErrorOfQueueStatus}
        title="Queue status unavailable"
      />

      <SimulationQueryErrorFeedback
        description="The waiting queue could not be loaded. Check the application status and try again."
        error={errorOfQueuedSimulations}
        headingLevel="h2"
        onRetry={retryQueue}
        refreshError={refreshErrorOfQueuedSimulations}
        title="Waiting queue unavailable"
      />

      {isQueueStatusPending ? (
        <>
          <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
            Loading worker-pool status.
          </span>
          <div
            aria-busy="true"
            aria-hidden="true"
            className="flex flex-col gap-2 rounded-lg border p-4"
          >
            <Skeleton aria-hidden="true" className="h-4 w-40" />
            <Skeleton aria-hidden="true" className="h-2 w-full" />
            <Skeleton aria-hidden="true" className="h-3 w-56" />
          </div>
        </>
      ) : null}

      {hasQueueStatusData ? (
        <Card size="sm">
          <CardContent className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium">Worker-pool utilization</span>
              <span className="text-muted-foreground tabular-nums">
                {countOfLeasedWorkers} / {workerPoolCapacity} slots occupied
              </span>
            </div>
            <Progress
              aria-label={`${percentageOfWorkerPoolInUse.toFixed(DECIMAL_PLACES_FOR_PERCENTAGE)}% of worker slots occupied`}
              className="w-full"
              value={percentageOfWorkerPoolInUse}
            />
            <p className="text-xs text-muted-foreground">
              A slot is reserved while a JVM worker starts, is checked, or executes a trial.
            </p>
          </CardContent>
        </Card>
      ) : null}

      {isActiveSimulationPending ? (
        <>
          <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
            Loading active simulation.
          </span>
          <div
            aria-busy="true"
            aria-hidden="true"
            className="flex flex-col gap-3 rounded-lg border p-4"
          >
            <div aria-hidden="true" className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <Skeleton aria-hidden="true" className="h-4 w-2/3" />
            <Skeleton aria-hidden="true" className="h-3 w-1/3" />
          </div>
        </>
      ) : null}

      <SimulationQueryErrorFeedback
        description="The active simulation details could not be loaded. Queue status and waiting simulations remain available."
        error={errorOfActiveSimulation}
        headingLevel="h2"
        onRetry={retryActiveSimulation}
        refreshError={refreshErrorOfActiveSimulation}
        title="Active simulation unavailable"
      />

      {activeSimulation === null ? null : (
        <CardForSimulation
          description={activeSimulation.id}
          heading="Active simulation"
          simulation={activeSimulation}
        >
          {summaryOfActiveSimulation === null ? null : (
            <BlockOfSimulationTrialProgress
              countOfTrialsRequested={activeSimulation.countOfTrialsRequested}
              summary={summaryOfActiveSimulation}
            />
          )}
          {isActiveSimulationSummaryPending ? (
            <>
              <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
                Loading active simulation trial progress.
              </span>
              <div aria-busy="true" aria-hidden="true" className="flex flex-col gap-2">
                <Skeleton aria-hidden="true" className="h-4 w-36" />
                <Skeleton aria-hidden="true" className="h-2 w-full" />
                <Skeleton aria-hidden="true" className="h-3 w-28" />
              </div>
            </>
          ) : null}
          <SimulationQueryErrorFeedback
            description="Trial progress for the active simulation could not be loaded."
            error={errorOfActiveSimulationSummary}
            headingLevel="h3"
            onRetry={retryActiveSimulationSummary}
            refreshError={refreshErrorOfActiveSimulationSummary}
            title="Trial progress unavailable"
          />
        </CardForSimulation>
      )}

      {hasQueueStatusData && idOfActiveSimulation === null ? (
        <Feedback
          assertive={false}
          border="dashed"
          description="The execution slot is available. A queued simulation will start when one is waiting."
          headingLevel="h2"
          icon={<IconActivity />}
          title="No active simulation"
          tone="muted"
        />
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <h2 className="heading-2">Waiting queue</h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {countOfQueuedSimulations} queued
        </span>
      </div>

      {isQueuedSimulationsPending ? (
        <>
          <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
            Loading waiting queue.
          </span>
          <div aria-busy="true" aria-hidden="true" className="grid gap-2">
            {PLACEHOLDERS_OF_SIMULATION_QUEUE.map((placeholder) => (
              <div
                aria-hidden="true"
                className="flex items-center gap-3 rounded-lg border p-3"
                key={placeholder}
              >
                <Skeleton className="size-8 rounded-full" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
            ))}
          </div>
        </>
      ) : null}

      {hasQueuedSimulations ? (
        <div className="flex flex-col gap-2">
          {queuedSimulations.map((entry) => (
            <CardForSimulation
              description={entry.simulation.id}
              key={entry.simulation.id}
              leading={
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">
                  {entry.queuePosition}
                </span>
              }
              simulation={entry.simulation}
            />
          ))}
        </div>
      ) : null}

      {hasQueuedSimulationsData && !hasQueuedSimulations ? (
        <Feedback
          assertive={false}
          border="simple"
          description="New simulations are automatically added here and start when the execution slot becomes available."
          headingLevel="h3"
          icon={<IconActivity />}
          title="The waiting queue is empty"
          tone="muted"
        />
      ) : null}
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

const Route = createFileRoute("/simulations/queue")({
  component: PageToViewSimulationQueue,
  loader: async ({ abortController, context, preload }) => {
    // Render the page shell immediately; the queue sections observe these queries and
    // render their own loading, error, and empty states as the results arrive.
    await Promise.all([
      startQueryWithDevelopmentState({
        abortController,
        idOfRoute: "/simulations/queue",
        optionsOfQuery: queriesOfSimulation.queueStatus(),
        preload,
        queryClient: context.queryClient,
      }),
      startQueryWithDevelopmentState({
        abortController,
        idOfRoute: "/simulations/queue",
        optionsOfQuery: queriesOfSimulation.queue(),
        preload,
        queryClient: context.queryClient,
      }),
    ]);
    return null;
  },
});

export { Route };
