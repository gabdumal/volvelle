import { IconActivity } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import { useSimulationQueueViewModel } from "@/features/simulations/hooks/use-simulation-queue-view-model";
import { DECIMAL_PLACES_FOR_PERCENTAGE } from "@/features/simulations/model/utilities-of-simulation";
import { BlockOfTrialProgressOfSimulation } from "@/features/simulations/views/block-of-trial-progress-of-simulation";
import { CardForSimulation } from "@/features/simulations/views/card-for-simulation";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { DataLoadingErrorState } from "@/shared/components/feedback/states/data-loading-error-state";
import { Section } from "@/shared/components/layout/section";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Progress } from "@/shared/components/ui/progress";
import { Skeleton } from "@/shared/components/ui/skeleton";

const PLACEHOLDERS_OF_SIMULATION_QUEUE = ["first", "second"] as const;

interface PropsOfSimulationQueryErrorFeedback {
  description: string;
  error: Error | null;
  hasData: boolean;
  onRetry: () => Promise<void>;
  staleDescription: string;
  staleTitle: string;
  title: string;
}

const SimulationQueryErrorFeedback = ({
  description,
  error,
  hasData,
  onRetry,
  staleDescription,
  staleTitle,
  title,
}: PropsOfSimulationQueryErrorFeedback) => {
  if (error === null) {
    return null;
  }

  if (!hasData) {
    return (
      <DataLoadingErrorState
        description={description}
        error={error}
        onRetry={onRetry}
        title={title}
      />
    );
  }

  return <ErrorAlert description={staleDescription} error={error} title={staleTitle} />;
};

const SectionOfSimulationQueue = () => {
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
      <Section title="Simulation queue">
        <DataLoadingErrorState
          description="The simulation queue could not be loaded. Check the application status and try again."
          error={errorOfQueueStatus}
          onRetry={retryQueue}
          title="Simulation queue could not be loaded"
        />
      </Section>
    );
  }

  return (
    <Section title="Simulation queue">
      <p className="text-sm text-muted-foreground">
        Simulations execute in FIFO order. One simulation runs at a time, while its trials use the
        available worker pool.
      </p>
      {errorOfQueueStatus === null ? null : (
        <ErrorAlert
          description={
            hasQueueStatusData
              ? "Queue status could not be refreshed. The last available status is still shown."
              : "Queue status is unavailable. Other queue information may still be shown."
          }
          error={errorOfQueueStatus}
          title="Queue status unavailable"
        />
      )}
      {errorOfQueuedSimulations === null ? null : (
        <ErrorAlert
          description={
            hasQueuedSimulationsData
              ? "The waiting queue could not be refreshed. The last available list is still shown."
              : "The waiting queue could not be loaded."
          }
          error={errorOfQueuedSimulations}
          title="Waiting queue unavailable"
        />
      )}
      {isQueueStatusPending ? (
        <div aria-busy="true" className="flex flex-col gap-2 rounded-lg border p-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-2 w-full" />
          <Skeleton className="h-3 w-56" />
        </div>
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
        <div aria-busy="true" className="flex flex-col gap-3 rounded-lg border p-4">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ) : null}
      <SimulationQueryErrorFeedback
        description="The active simulation details could not be loaded. Queue status and waiting simulations remain available."
        error={errorOfActiveSimulation}
        hasData={typeof activeSimulation !== "undefined"}
        onRetry={retryActiveSimulation}
        staleDescription="The active simulation details could not be refreshed. The last available details are still shown."
        staleTitle="Active simulation may be out of date"
        title="Active simulation unavailable"
      />
      {typeof activeSimulation === "undefined" ? null : (
        <CardForSimulation
          description={activeSimulation.id}
          heading="Active simulation"
          simulation={activeSimulation}
        >
          {typeof summaryOfActiveSimulation === "undefined" ? null : (
            <BlockOfTrialProgressOfSimulation
              countOfTrialsRequested={activeSimulation.countOfTrialsRequested}
              summary={summaryOfActiveSimulation}
            />
          )}
          {isActiveSimulationSummaryPending ? (
            <div aria-busy="true" className="flex flex-col gap-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-2 w-full" />
              <Skeleton className="h-3 w-28" />
            </div>
          ) : null}
          <SimulationQueryErrorFeedback
            description="Trial progress for the active simulation could not be loaded."
            error={errorOfActiveSimulationSummary}
            hasData={typeof summaryOfActiveSimulation !== "undefined"}
            onRetry={retryActiveSimulationSummary}
            staleDescription="Trial progress could not be refreshed. The last available results are still shown."
            staleTitle="Trial progress may be out of date"
            title="Trial progress unavailable"
          />
        </CardForSimulation>
      )}
      {hasQueueStatusData && idOfActiveSimulation === null ? (
        <EmptyState
          appearance="dashed"
          description="The execution slot is available. A queued simulation will start when one is waiting."
          icon={<IconActivity />}
          title="No active simulation"
          tone="neutral"
        />
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Waiting queue</h3>
        <span className="text-xs text-muted-foreground tabular-nums">
          {countOfQueuedSimulations} queued
        </span>
      </div>
      {isQueuedSimulationsPending ? (
        <div aria-busy="true" className="grid gap-2">
          {PLACEHOLDERS_OF_SIMULATION_QUEUE.map((placeholder) => (
            <div className="flex items-center gap-3 rounded-lg border p-3" key={placeholder}>
              <Skeleton className="size-8 rounded-full" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
          ))}
        </div>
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
        <EmptyState
          description="New simulations are automatically added here and start when the execution slot becomes available."
          icon={<IconActivity />}
          title="The waiting queue is empty"
        />
      ) : null}
      <p className="text-xs text-muted-foreground">
        Queue status refreshes automatically.{" "}
        <Link className="underline underline-offset-4" to="/projects">
          Choose a variant
        </Link>{" "}
        to create another simulation.
      </p>
    </Section>
  );
};

export { SectionOfSimulationQueue };
