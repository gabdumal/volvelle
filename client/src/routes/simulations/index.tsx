import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";

import type {
  ResponseOfSimulationQueueStatus_Serialize,
  SimulationInQueue_Serialize,
} from "@/shared/api/generated/simulations/commands";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";
import { ProgressOfSimulation } from "@/features/simulations/views/progress-of-simulation";
import { ButtonForEntityName } from "@/shared/components/collections/button-for-entity-name";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { StatusOfProgress } from "@/shared/components/status-of-progress";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { EMPTY } from "@/shared/lib/utils";
import { type StateOfQuery, stateOfQuery } from "@/shared/query/state-of-query";

const PLACEHOLDERS_OF_SIMULATION_QUEUE = ["first", "second"] as const;

type StateOfSimulationQueueStatus = StateOfQuery<ResponseOfSimulationQueueStatus_Serialize>;
type StateOfSimulationQueue = StateOfQuery<SimulationInQueue_Serialize[]>;

interface PropsOfSectionOfWorkerPoolUtilization {
  onRetry: () => Promise<void>;
  stateOfQueueStatus: StateOfSimulationQueueStatus;
}

const SectionOfWorkerPoolUtilization = ({
  onRetry,
  stateOfQueueStatus,
}: PropsOfSectionOfWorkerPoolUtilization) => {
  const content = (() => {
    switch (stateOfQueueStatus.kind) {
      case "loading":
        return <StateOfPendingContent label="Loading worker-pool status…" tone="muted" />;

      case "error":
        return (
          <StateOfDataLoadingError
            description="Queue status could not be loaded. Check the application status and try again."
            error={stateOfQueueStatus.error}
            headingLevel="h3"
            onRetry={onRetry}
            title="Queue status unavailable"
          />
        );

      case "data":
        return (
          <>
            {typeof stateOfQueueStatus.refreshError !== "undefined" && (
              <DataRefreshWarning
                error={stateOfQueueStatus.refreshError}
                headingLevel="h3"
                onRetry={onRetry}
              />
            )}

            <StatusOfProgress
              concludedTerm="occupied"
              countOfAll={stateOfQueueStatus.data.workerPoolCapacity}
              countOfConcluded={stateOfQueueStatus.data.countOfLeasedWorkers}
              nameOfResource="slots"
            />
          </>
        );

      case "idle":
      default:
        throw new Error("Unexpected worker-pool query state.", { cause: stateOfQueueStatus });
    }
  })();

  return <Section title="Worker-pool">{content}</Section>;
};

interface PropsOfSectionOfActiveSimulation {
  onRetryQueueStatus: () => Promise<void>;
  stateOfQueueStatus: StateOfSimulationQueueStatus;
}

const SectionOfActiveSimulation = ({
  onRetryQueueStatus,
  stateOfQueueStatus,
}: PropsOfSectionOfActiveSimulation) => {
  const idOfActiveSimulation =
    stateOfQueueStatus.kind === "data" ? stateOfQueueStatus.data.idOfActiveSimulation : null;

  const queryOfActiveSimulation = useQuery({
    ...queriesOfSimulation.detail(idOfActiveSimulation ?? ""),
    enabled: idOfActiveSimulation !== null,
  });
  const stateOfActiveSimulation = stateOfQuery(queryOfActiveSimulation);

  const queryOfActiveSimulationSummary = useQuery({
    ...queriesOfSimulation.summary(idOfActiveSimulation ?? ""),
    enabled: idOfActiveSimulation !== null && stateOfActiveSimulation.kind === "data",
  });
  const stateOfActiveSimulationSummary = stateOfQuery(queryOfActiveSimulationSummary);

  const retryActiveSimulation = async (): Promise<void> => {
    await queryOfActiveSimulation.refetch({ throwOnError: true });
  };
  const retryActiveSimulationSummary = async (): Promise<void> => {
    await queryOfActiveSimulationSummary.refetch({ throwOnError: true });
  };

  const statusBadge = (() => {
    if (idOfActiveSimulation === null) {
      return null;
    }

    switch (stateOfActiveSimulation.kind) {
      case "data":
        return <BadgeForSimulationStatus status={stateOfActiveSimulation.data.status} />;

      case "error":
      case "loading":
        return null;

      case "idle":
      default:
        throw new Error("Unexpected active-simulation query state.", {
          cause: stateOfActiveSimulation,
        });
    }
  })();

  const content = (() => {
    switch (stateOfQueueStatus.kind) {
      case "loading":
        return <StateOfPendingContent label="Loading active-simulation status…" tone="muted" />;

      case "error":
        return (
          <StateOfDataLoadingError
            description="The active simulation could not be identified because queue status is unavailable."
            error={stateOfQueueStatus.error}
            headingLevel="h3"
            onRetry={onRetryQueueStatus}
            title="Active simulation unavailable"
          />
        );

      case "data":
        if (idOfActiveSimulation === null) {
          return (
            <Alert className="text-muted-foreground" role="note">
              No simulation is currently active. A queued simulation will start when the execution
              slot becomes available.
            </Alert>
          );
        }

        switch (stateOfActiveSimulation.kind) {
          case "loading":
            return <StateOfPendingContent label="Loading active simulation…" tone="muted" />;

          case "error":
            return (
              <StateOfDataLoadingError
                description="The active simulation details could not be loaded."
                error={stateOfActiveSimulation.error}
                headingLevel="h3"
                onRetry={retryActiveSimulation}
                title="Active simulation unavailable"
              />
            );

          case "data":
            return (
              <div className="flex flex-col gap-3">
                {typeof stateOfActiveSimulation.refreshError !== "undefined" && (
                  <DataRefreshWarning
                    description="The latest active simulation details could not be loaded. Previously loaded information remains visible and may be out of date."
                    error={stateOfActiveSimulation.refreshError}
                    headingLevel="h3"
                    onRetry={retryActiveSimulation}
                  />
                )}

                <ListOfDescriptionEntries>
                  <EntryOfDescriptionList term="Name">
                    <ButtonForEntityName
                      nativeButton={false}
                      render={
                        <Link
                          params={{
                            idOfProject: stateOfActiveSimulation.data.idOfProject,
                            idOfPrototype: stateOfActiveSimulation.data.idOfPrototype,
                            idOfSimulation: stateOfActiveSimulation.data.id,
                            idOfVariant: stateOfActiveSimulation.data.idOfVariant,
                          }}
                          to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation"
                        />
                      }
                    >
                      {stateOfActiveSimulation.data.name}
                    </ButtonForEntityName>
                  </EntryOfDescriptionList>
                </ListOfDescriptionEntries>

                <Section headingLevel="h3" title="Trial progress">
                  {(() => {
                    switch (stateOfActiveSimulationSummary.kind) {
                      case "idle":
                      case "loading":
                        return (
                          <StateOfPendingContent
                            label="Loading active simulation trial progress…"
                            size="sm"
                            tone="muted"
                          />
                        );

                      case "error":
                        return (
                          <StateOfDataLoadingError
                            description="Trial progress for the active simulation could not be loaded."
                            error={stateOfActiveSimulationSummary.error}
                            headingLevel="h4"
                            onRetry={retryActiveSimulationSummary}
                            title="Trial progress unavailable"
                          />
                        );

                      case "data":
                        return (
                          <div className="flex flex-col gap-3">
                            {typeof stateOfActiveSimulationSummary.refreshError !== "undefined" && (
                              <DataRefreshWarning
                                error={stateOfActiveSimulationSummary.refreshError}
                                headingLevel="h4"
                                onRetry={retryActiveSimulationSummary}
                              />
                            )}

                            <ProgressOfSimulation summary={stateOfActiveSimulationSummary.data} />
                          </div>
                        );

                      default:
                        throw new Error("Unexpected active-simulation summary query state.", {
                          cause: stateOfActiveSimulationSummary,
                        });
                    }
                  })()}
                </Section>
              </div>
            );

          case "idle":
          default:
            throw new Error("Unexpected active-simulation query state.", {
              cause: stateOfActiveSimulation,
            });
        }

      case "idle":
      default:
        throw new Error("Unexpected queue-status query state.", { cause: stateOfQueueStatus });
    }
  })();

  return (
    <Section
      {...(statusBadge === null ? {} : { pills: statusBadge })}
      className="gap-3"
      display="inline"
      displayOfPills="flex"
      title="Active simulation"
    >
      {content}
    </Section>
  );
};

interface PropsOfSectionOfWaitingQueue {
  countOfQueuedSimulations: number | null;
  onRetry: () => Promise<void>;
  stateOfQueue: StateOfSimulationQueue;
}

const SectionOfWaitingQueue = ({
  countOfQueuedSimulations,
  onRetry,
  stateOfQueue,
}: PropsOfSectionOfWaitingQueue) => {
  const content = (() => {
    switch (stateOfQueue.kind) {
      case "loading":
        return (
          <>
            <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
              Loading waiting queue…
            </span>
            <div aria-busy="true" aria-hidden="true" className="grid gap-2">
              {PLACEHOLDERS_OF_SIMULATION_QUEUE.map((placeholder) => (
                <div
                  aria-hidden="true"
                  className="grid grid-cols-[auto_1fr] items-center gap-3 rounded-2xl border p-3"
                  key={placeholder}
                >
                  <Skeleton className="size-8 rounded-full" />
                  <div className="flex w-full flex-col gap-2 @sm/page:flex-row">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-3 w-22.5" />
                    </div>
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          </>
        );

      case "error":
        return (
          <StateOfDataLoadingError
            description="The waiting queue could not be loaded. Check the application status and try again."
            error={stateOfQueue.error}
            headingLevel="h3"
            onRetry={onRetry}
            title="Waiting queue unavailable"
          />
        );

      case "data":
        return (
          <>
            {typeof stateOfQueue.refreshError !== "undefined" && (
              <DataRefreshWarning
                error={stateOfQueue.refreshError}
                headingLevel="h3"
                onRetry={onRetry}
              />
            )}

            {(() => {
              switch (stateOfQueue.data.length) {
                case EMPTY:
                  return (
                    <Alert className="text-muted-foreground" role="note">
                      No simulations are waiting in the queue.
                    </Alert>
                  );

                default:
                  return (
                    <ol aria-label="Waiting simulations" className="flex flex-col gap-2">
                      {stateOfQueue.data.map(({ queuePosition, simulation }) => (
                        <li
                          className="flex min-w-0 gap-3 rounded-2xl border p-3"
                          key={simulation.id}
                        >
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium tabular-nums">
                            {queuePosition.toLocaleString()}
                          </span>

                          <div className="flex w-full flex-col gap-1 @sm/page:flex-row">
                            <div className="flex min-w-0 flex-1 flex-col">
                              <ButtonForEntityName
                                nativeButton={false}
                                render={
                                  <Link
                                    params={{
                                      idOfProject: simulation.idOfProject,
                                      idOfPrototype: simulation.idOfPrototype,
                                      idOfSimulation: simulation.id,
                                      idOfVariant: simulation.idOfVariant,
                                    }}
                                    to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation"
                                  />
                                }
                              >
                                {simulation.name}
                              </ButtonForEntityName>

                              <span className="text-xs text-muted-foreground">
                                <span className="tabular-nums">
                                  {simulation.countOfTrialsRequested.toLocaleString()}
                                </span>{" "}
                                trials requested
                              </span>
                            </div>

                            <BadgeForSimulationStatus status={simulation.status} />
                          </div>
                        </li>
                      ))}
                    </ol>
                  );
              }
            })()}
          </>
        );

      case "idle":
      default:
        throw new Error("Unexpected waiting-queue query state.", { cause: stateOfQueue });
    }
  })();

  const badgeOfQueuedCount =
    countOfQueuedSimulations === null ? null : (
      <Badge variant="secondary">
        <span className="tabular-nums">{countOfQueuedSimulations.toLocaleString()}</span> queued
      </Badge>
    );

  return (
    <Section
      {...(badgeOfQueuedCount === null ? {} : { pills: badgeOfQueuedCount })}
      display="inline"
      displayOfPills="flex"
      title="Waiting queue"
    >
      {content}
    </Section>
  );
};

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
