import { Link } from "@tanstack/react-router";

import type { SimulationInQueue_Serialize } from "@/shared/api/generated/simulations/commands";

import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";
import { ButtonForEntityName } from "@/shared/components/collections/button-for-entity-name";
import { NumberedList } from "@/shared/components/collections/numbered-list";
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
        <NumberedList
          ariaLabel="Waiting simulations"
          getKey={({ simulation }) => simulation.id}
          getNumber={({ queuePosition }) => queuePosition}
          items={queue}
          renderItem={({ simulation }) => (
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
          )}
        />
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
