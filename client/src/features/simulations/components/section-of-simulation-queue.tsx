import { IconActivity } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { isLoadErrorOfSimulation } from "@/features/simulations/api/api-of-simulation";
import {
  queriesOfSimulation,
  shouldPollSimulation,
} from "@/features/simulations/api/queries-of-simulation";
import { BadgeForSimulationStatus } from "@/features/simulations/components/badge-for-simulation-status";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ProgressIndicator } from "@/shared/components/feedback/progress-indicator";
import { Section } from "@/shared/components/layout/section";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { EMPTY } from "@/shared/lib/utils";

const PERCENTAGE_SCALE = 100;
const DECIMAL_PLACES_FOR_PERCENTAGE = 0;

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
  const countOfResolvedTrials = summaryOfActiveSimulation
    ? summaryOfActiveSimulation.countOfCompletedTrials +
      summaryOfActiveSimulation.countOfTruncatedTrials +
      summaryOfActiveSimulation.countOfCancelledTrials +
      summaryOfActiveSimulation.countOfFailedTrials +
      summaryOfActiveSimulation.countOfSkippedTrials
    : EMPTY;
  const percentageOfResolvedTrials =
    typeof activeSimulation !== "undefined" && activeSimulation.countOfTrialsRequested > EMPTY
      ? Math.min(
          PERCENTAGE_SCALE,
          (countOfResolvedTrials / activeSimulation.countOfTrialsRequested) * PERCENTAGE_SCALE,
        )
      : EMPTY;
  const error = queueStatusQuery.error ?? queueQuery.error ?? activeSimulationQuery.error;
  const workerPoolCapacity = queueStatusQuery.data?.workerPoolCapacity ?? EMPTY;
  const countOfLeasedWorkers = Math.min(
    queueStatusQuery.data?.countOfLeasedWorkers ?? EMPTY,
    workerPoolCapacity,
  );
  const percentageOfWorkerPoolInUse =
    workerPoolCapacity > EMPTY
      ? (countOfLeasedWorkers / workerPoolCapacity) * PERCENTAGE_SCALE
      : EMPTY;

  if (error && isLoadErrorOfSimulation(error)) {
    return (
      <Section title="Simulation queue">
        <Alert variant="destructive">
          <AlertTitle>Could not load the simulation queue</AlertTitle>
          <AlertDescription>{error.message}</AlertDescription>
        </Alert>
      </Section>
    );
  }

  return (
    <Section
      subtitle="Simulations execute in FIFO order. Only one simulation runs at a time; its trials use the available worker pool."
      title="Simulation queue"
    >
      {queueStatusQuery.isPending || queueQuery.isPending ? (
        <p className="text-sm text-muted-foreground">Loading queue…</p>
      ) : null}
      {queueStatusQuery.data ? (
        <Card size="sm">
          <CardContent className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium">Worker-pool utilization</span>
              <span className="text-muted-foreground tabular-nums">
                {countOfLeasedWorkers} / {workerPoolCapacity} slots occupied
              </span>
            </div>
            <ProgressIndicator
              label={`${percentageOfWorkerPoolInUse.toFixed(DECIMAL_PLACES_FOR_PERCENTAGE)}% of worker slots occupied`}
              percentage={percentageOfWorkerPoolInUse}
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
      {activeSimulation ? (
        <Card size="sm">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle>Active simulation</CardTitle>
            <BadgeForSimulationStatus status={activeSimulation.status} />
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="min-w-0">
              <p className="font-medium">{activeSimulation.name}</p>
              <p className="text-xs text-muted-foreground">
                {activeSimulation.countOfTrialsRequested.toLocaleString()} trials ·{" "}
                {activeSimulation.id}
              </p>
            </div>
            {summaryOfActiveSimulation ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium">Trial progress</span>
                  <span className="text-muted-foreground tabular-nums">
                    {countOfResolvedTrials.toLocaleString()} /{" "}
                    {activeSimulation.countOfTrialsRequested.toLocaleString()} resolved
                  </span>
                </div>
                <ProgressIndicator
                  label={`${percentageOfResolvedTrials.toFixed(DECIMAL_PLACES_FOR_PERCENTAGE)}% of trials resolved`}
                  percentage={percentageOfResolvedTrials}
                />
              </div>
            ) : null}
            {activeSimulationSummaryQuery.isPending ? (
              <p className="text-xs text-muted-foreground">Loading trial progress…</p>
            ) : null}
            {activeSimulationSummaryQuery.error ? (
              <p className="text-xs text-muted-foreground">Trial progress is unavailable.</p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
      {queueStatusQuery.isSuccess && idOfActiveSimulation === null ? (
        <div className="rounded-3xl border border-dashed p-4 text-sm text-muted-foreground">
          No simulation currently owns the execution slot.
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Waiting queue</h3>
        <span className="text-xs text-muted-foreground tabular-nums">
          {queueQuery.data?.length ?? queueStatusQuery.data?.countOfQueuedSimulations ?? EMPTY}{" "}
          queued
        </span>
      </div>
      {typeof queueQuery.data !== "undefined" && queueQuery.data.length > EMPTY ? (
        <div className="flex flex-col gap-2">
          {queueQuery.data.map((entry) => (
            <Card key={entry.simulation.id} size="sm">
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">
                    {entry.queuePosition}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{entry.simulation.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {entry.simulation.countOfTrialsRequested.toLocaleString()} trials ·{" "}
                      {entry.simulation.id}
                    </p>
                  </div>
                </div>
                <BadgeForSimulationStatus status={entry.simulation.status} />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : queueQuery.isSuccess && (queueQuery.data?.length ?? EMPTY) === EMPTY ? (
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
