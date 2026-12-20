import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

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

interface PropsOfSectionOfActiveSimulation {
  idOfActiveSimulation: string | null;
}

export const SectionOfActiveSimulation = ({
  idOfActiveSimulation,
}: PropsOfSectionOfActiveSimulation) => {
  const queryOfActiveSimulation = useQuery({
    ...queriesOfSimulation.detail(idOfActiveSimulation ?? ""),
    enabled: idOfActiveSimulation !== null,
  });
  const simulation = queryOfActiveSimulation.data;
  const queryOfActiveSimulationProgress = useQuery({
    ...queriesOfSimulation.progress(idOfActiveSimulation ?? ""),
    enabled: Boolean(idOfActiveSimulation),
  });

  const retryActiveSimulation = async (): Promise<void> => {
    await queryOfActiveSimulation.refetch({ throwOnError: true });
  };
  const retryActiveSimulationProgress = async (): Promise<void> => {
    await queryOfActiveSimulationProgress.refetch({ throwOnError: true });
  };

  const content = (() => {
    if (idOfActiveSimulation === null) {
      return (
        <Alert className="text-muted-foreground" role="note">
          No simulation is currently active. A queued simulation will start when the execution slot
          becomes available.
        </Alert>
      );
    }

    if (!simulation) {
      return queryOfActiveSimulation.isError ? (
        <StateOfDataLoadingError
          description="The active simulation details could not be loaded."
          error={queryOfActiveSimulation.error}
          headingLevel="h3"
          onRetry={retryActiveSimulation}
          title="Active simulation unavailable"
        />
      ) : (
        <StateOfPendingContent label="Loading active simulation…" tone="muted" />
      );
    }

    return (
      <div className="flex flex-col gap-3">
        {queryOfActiveSimulation.isError ? (
          <DataRefreshWarning
            description="The latest active simulation details could not be loaded. Previously loaded information remain visible and may be out of date."
            error={queryOfActiveSimulation.error}
            headingLevel="h3"
            onRetry={retryActiveSimulation}
          />
        ) : null}

        <ListOfDescriptionEntries>
          <EntryOfDescriptionList term="Name">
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
          </EntryOfDescriptionList>
        </ListOfDescriptionEntries>

        <Section headingLevel="h3" title="Trial progress">
          {(() => {
            if (queryOfActiveSimulationProgress.data) {
              return (
                <div className="flex flex-col gap-3">
                  {queryOfActiveSimulationProgress.isError ? (
                    <DataRefreshWarning
                      error={queryOfActiveSimulationProgress.error}
                      headingLevel="h4"
                      onRetry={retryActiveSimulationProgress}
                    />
                  ) : null}
                  <ProgressOfSimulation
                    countOfTrialsRequested={simulation.countOfTrialsRequested}
                    progress={queryOfActiveSimulationProgress.data}
                  />
                </div>
              );
            }

            if (queryOfActiveSimulationProgress.isError) {
              return (
                <StateOfDataLoadingError
                  description="Trial progress for the active simulation could not be loaded."
                  error={queryOfActiveSimulationProgress.error}
                  headingLevel="h4"
                  onRetry={retryActiveSimulationProgress}
                  title="Trial progress unavailable"
                />
              );
            }

            return (
              <StateOfPendingContent
                label="Loading active simulation trial progress…"
                size="sm"
                tone="muted"
              />
            );
          })()}
        </Section>
      </div>
    );
  })();

  return (
    <Section
      className="gap-3"
      display="inline"
      displayOfPills="flex"
      pills={simulation ? <BadgeForSimulationStatus status={simulation.status} /> : null}
      title="Active simulation"
    >
      {content}
    </Section>
  );
};
