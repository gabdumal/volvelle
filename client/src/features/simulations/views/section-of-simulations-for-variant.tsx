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
      {simulationsQuery.isPending ? (
        <SkeletonOfDataTable countOfColumns={4} responsiveMode="mobile-cards" />
      ) : null}
      {simulationsQuery.isError && typeof simulationsQuery.data === "undefined" ? (
        <DataLoadingErrorState
          description="The simulations for this variant could not be loaded."
          error={simulationsQuery.error}
          onRetry={async () => {
            await simulationsQuery.refetch({ throwOnError: true });
          }}
          title="Simulations could not be loaded"
        />
      ) : null}
      {simulationsQuery.isError && typeof simulationsQuery.data !== "undefined" ? (
        <ErrorAlert
          description="The latest simulations could not be loaded. Showing the last available list."
          error={simulationsQuery.error}
          title="Simulation list may be out of date"
        />
      ) : null}
      {typeof simulationsQuery.data === "undefined" ? null : (
        <TableOfSimulationsForVariant
          idOfProject={idOfProject}
          idOfPrototype={idOfPrototype}
          idOfVariant={idOfVariant}
          simulations={simulationsQuery.data}
        />
      )}
    </Section>
  );
};

export { SectionOfSimulationsForVariant };
