import { IconPlus } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { TableOfSimulationsForVariant } from "@/features/simulations/tables/table-of-simulations-for-variant";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table/views/skeleton-of-data-table";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { DataLoadingErrorState } from "@/shared/components/feedback/states/data-loading-error-state";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { stateOfQuery } from "@/shared/query/state-of-query";

interface PropsOfSectionOfSimulationsForVariant {
  idOfProject: string;
  idOfPrototype: string;
  idOfVariant: string;
}

const SectionOfSimulationsForVariant = ({
  idOfProject,
  idOfPrototype,
  idOfVariant,
}: PropsOfSectionOfSimulationsForVariant) => {
  const simulationsQuery = useQuery(queriesOfSimulation.listOfVariant(idOfVariant));
  const stateOfSimulations = stateOfQuery(simulationsQuery);

  return (
    <Section
      actions={
        <Button
          nativeButton={false}
          render={
            <Link
              params={{ idOfProject, idOfPrototype, idOfVariant }}
              to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/create"
            />
          }
          size="sm"
        >
          <IconPlus aria-hidden="true" />
          New simulation
        </Button>
      }
      title="Simulations"
      variant="data-table"
    >
      {stateOfSimulations.kind === "loading" ? (
        <SkeletonOfDataTable countOfColumns={4} responsiveMode="mobile-cards" />
      ) : null}
      {stateOfSimulations.kind === "error" ? (
        <DataLoadingErrorState
          description="The simulations for this variant could not be loaded."
          error={stateOfSimulations.error}
          onRetry={async () => {
            await simulationsQuery.refetch({ throwOnError: true });
          }}
          title="Simulations could not be loaded"
        />
      ) : null}
      {stateOfSimulations.kind === "data" ? (
        <>
          {stateOfSimulations.error === null ? null : (
            <ErrorAlert
              description="The latest simulations could not be loaded. Showing the last available list."
              error={stateOfSimulations.error}
              title="Simulation list may be out of date"
            />
          )}
          <TableOfSimulationsForVariant
            idOfProject={idOfProject}
            idOfPrototype={idOfPrototype}
            idOfVariant={idOfVariant}
            simulations={stateOfSimulations.data}
          />
        </>
      ) : null}
    </Section>
  );
};

export { SectionOfSimulationsForVariant };
