import { Link } from "@tanstack/react-router";

import type { SimulationInQueue_Serialize } from "@/shared/api/generated/simulations/commands";
import type { StateOfQuery } from "@/shared/query/state-of-query";

import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";
import { ButtonForEntityName } from "@/shared/components/collections/button-for-entity-name";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Section } from "@/shared/components/layout/section";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { EMPTY } from "@/shared/lib/utils";

type StateOfSimulationQueue = StateOfQuery<SimulationInQueue_Serialize[]>;

const PLACEHOLDERS_OF_SIMULATION_QUEUE = ["first", "second"] as const;

interface PropsOfSectionOfWaitingQueue {
  countOfQueuedSimulations: number | null;
  onRetry: () => Promise<void>;
  stateOfQueue: StateOfSimulationQueue;
}

export const SectionOfWaitingQueue = ({
  countOfQueuedSimulations,
  onRetry,
  stateOfQueue,
}: PropsOfSectionOfWaitingQueue) => {
  const content = (() => {
    switch (stateOfQueue.kind) {
      case "loading":
        return (
          <StateOfPendingContent className="flex-col" label="Loading waiting queue…">
            <div className="grid gap-2">
              {PLACEHOLDERS_OF_SIMULATION_QUEUE.map((placeholder) => (
                <div
                  className="grid grid-cols-[auto_1fr] items-center gap-3 rounded-2xl border p-3"
                  key={placeholder}
                >
                  <Skeleton className="size-8 rounded-full" />
                  <div className="flex min-w-0 w-full flex-wrap items-center gap-2">
                    <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-3 w-22.5" />
                    </div>
                    <Skeleton className="h-5 w-20 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          </StateOfPendingContent>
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

                          <div className="flex min-w-0 w-full flex-wrap items-center gap-1">
                            <div className="flex min-w-0 flex-1 basis-40 flex-col">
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
