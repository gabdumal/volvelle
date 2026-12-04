import { IconActivity } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { isLoadErrorOfSimulation } from "@/features/simulations/api/api-of-simulation";
import {
  queriesOfSimulation,
  shouldPollSimulation,
} from "@/features/simulations/api/queries-of-simulation";
import { BlockOfTrialProgressOfSimulation } from "@/features/simulations/components/block-of-trial-progress-of-simulation";
import { CardForSimulation } from "@/features/simulations/components/card-for-simulation";
import {
  DECIMAL_PLACES_FOR_PERCENTAGE,
  percentageOfTotal,
} from "@/features/simulations/utilities-of-simulation";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { EmptyStateForDataLoadingError } from "@/shared/components/feedback/loading/empty-state-for-data-loading-error";
import { Section } from "@/shared/components/layout/section";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Progress } from "@/shared/components/ui/progress";
import { EMPTY } from "@/shared/lib/utils";

const SectionOfSimulationQueue = () => {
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
  const summaryOfActiveSimulation = activeSimulationSummaryQuery.data;
  const queuedSimulations = queueQuery.data ?? [];
  const hasQueuedSimulations = queuedSimulations.length > EMPTY;
  const error = queueStatusQuery.error ?? queueQuery.error ?? activeSimulationQuery.error;
  const workerPoolCapacity = queueStatusQuery.data?.workerPoolCapacity ?? EMPTY;
  const countOfLeasedWorkers = Math.min(
    queueStatusQuery.data?.countOfLeasedWorkers ?? EMPTY,
    workerPoolCapacity,
  );
  const percentageOfWorkerPoolInUse = percentageOfTotal(countOfLeasedWorkers, workerPoolCapacity);

  if (error !== null && isLoadErrorOfSimulation(error)) {
    return (
      <Section title="Simulation queue">
        <EmptyStateForDataLoadingError
          description="The simulation queue could not be loaded. Check the application status and try again."
          onRetry={async () => {
            await Promise.all([
              queueStatusQuery.refetch(),
              queueQuery.refetch(),
              ...(idOfActiveSimulation === null ? [] : [activeSimulationQuery.refetch()]),
            ]);
          }}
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
      {queueStatusQuery.isPending || queueQuery.isPending ? (
        <p className="text-sm text-muted-foreground">Loading queue…</p>
      ) : null}
      {queueStatusQuery.isSuccess ? (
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
      {activeSimulationQuery.isPending && idOfActiveSimulation !== null ? (
        <p className="text-sm text-muted-foreground">Loading active simulation…</p>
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
          {activeSimulationSummaryQuery.isPending ? (
            <p className="text-xs text-muted-foreground">Loading trial progress…</p>
          ) : null}
          {activeSimulationSummaryQuery.isError ? (
            <p className="text-xs text-muted-foreground">Trial progress is unavailable.</p>
          ) : null}
        </CardForSimulation>
      )}
      {queueStatusQuery.isSuccess && idOfActiveSimulation === null ? (
        <EmptyState
          description="The execution slot is available. A queued simulation will start when one is waiting."
          icon={<IconActivity />}
          title="No active simulation"
          variant="search"
        />
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Waiting queue</h3>
        <span className="text-xs text-muted-foreground tabular-nums">
          {queueQuery.data?.length ?? queueStatusQuery.data?.countOfQueuedSimulations ?? EMPTY}{" "}
          queued
        </span>
      </div>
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
      {queueQuery.isSuccess && !hasQueuedSimulations ? (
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
