import { IconActivity } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";

import { isLoadErrorOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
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

const SectionOfSimulationQueue = () => {
  const {
    activeSimulation,
    countOfLeasedWorkers,
    countOfQueuedSimulations,
    error,
    errorOfActiveSimulationSummary,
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
    retryQueue,
    summaryOfActiveSimulation,
    workerPoolCapacity,
  } = useSimulationQueueViewModel();

  const hasQueueData = hasQueueStatusData || hasQueuedSimulationsData;
  const hasQueueLoadError = error !== null && isLoadErrorOfSimulation(error);

  if (hasQueueLoadError && !hasQueueData) {
    return (
      <Section title="Simulation queue">
        <DataLoadingErrorState
          description="The simulation queue could not be loaded. Check the application status and try again."
          error={error}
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
      {hasQueueLoadError ? (
        <ErrorAlert
          description="The queue could not be refreshed. Previously loaded information is still shown."
          error={error}
          title="Queue refresh failed"
        />
      ) : null}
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
          {errorOfActiveSimulationSummary === null ? null : (
            <ErrorAlert
              description="Trial progress could not be refreshed. Showing the last available results when possible."
              error={errorOfActiveSimulationSummary}
              title="Trial progress unavailable"
            />
          )}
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
