import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import type { ResponseOfSimulationQueueStatus_Serialize } from "@/shared/api/generated/simulations/commands";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";
import { ProgressOfSimulation } from "@/features/simulations/views/progress-of-simulation";
import { ButtonForEntityName } from "@/shared/components/collections/button-for-entity-name";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Section } from "@/shared/components/layout/section";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { Alert } from "@/shared/components/ui/alert";
import { type StateOfQuery, stateOfQuery } from "@/shared/query/state-of-query";

type StateOfSimulationQueueStatus = StateOfQuery<ResponseOfSimulationQueueStatus_Serialize>;

interface PropsOfSectionOfActiveSimulation {
  onRetryQueueStatus: () => Promise<void>;
  stateOfQueueStatus: StateOfSimulationQueueStatus;
}

export const SectionOfActiveSimulation = ({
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
