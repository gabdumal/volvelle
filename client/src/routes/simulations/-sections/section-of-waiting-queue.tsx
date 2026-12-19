import { Link } from "@tanstack/react-router";

import type { SimulationInQueue_Serialize } from "@/shared/api/generated/simulations/commands";

import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";
import { ButtonForEntityName } from "@/shared/components/collections/button-for-entity-name";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { Section } from "@/shared/components/layout/section";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfWaitingQueue {
  onRetry: () => Promise<void>;
  queue: SimulationInQueue_Serialize[];
  refreshError: Error | null;
}

export const SectionOfWaitingQueue = ({
  onRetry,
  queue,
  refreshError,
}: PropsOfSectionOfWaitingQueue) => {
  const content = (
    <>
      {refreshError === null ? null : (
        <DataRefreshWarning error={refreshError} headingLevel="h3" onRetry={onRetry} />
      )}
      {queue.length === EMPTY ? (
        <Alert className="text-muted-foreground" role="note">
          No simulations are waiting in the queue.
        </Alert>
      ) : (
        <ol aria-label="Waiting simulations" className="flex flex-col gap-2">
          {queue.map(({ queuePosition, simulation }) => (
            <li className="flex min-w-0 gap-3 rounded-2xl border p-3" key={simulation.id}>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium tabular-nums">
                {queuePosition.toLocaleString()}
              </span>

              <div className="flex w-full min-w-0 flex-wrap items-center gap-1">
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
                        search={(previous) => ({ ...previous, tab: "variants" })}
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
      )}
    </>
  );

  const badgeOfWaitingCount = (
    <Badge variant="secondary">
      <span className="tabular-nums">{queue.length.toLocaleString()}</span> waiting
    </Badge>
  );

  return (
    <Section
      display="inline"
      displayOfPills="flex"
      pills={badgeOfWaitingCount}
      title="Waiting queue"
    >
      {content}
    </Section>
  );
};
