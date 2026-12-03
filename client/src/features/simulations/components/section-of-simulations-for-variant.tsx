import { IconPlus } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { TableOfSimulationsForVariant } from "@/features/simulations/tables/table-of-simulations-for-variant";
import { SkeletonOfDataTable } from "@/shared/components/collections/data-table";
import { EmptyStateForDataLoadingError } from "@/shared/components/feedback/loading/empty-state-for-data-loading-error";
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
      subtitle="Independent runs created from this immutable game variant. Identical configurations are allowed as separate experiments."
      title="Simulations"
      variant="data-table"
    >
      {simulationsQuery.isPending ? (
        <SkeletonOfDataTable countOfColumns={4} responsiveMode="mobile-cards" />
      ) : null}
      {simulationsQuery.isError ? (
        <EmptyStateForDataLoadingError
          description="The simulations for this variant could not be loaded."
          onRetry={async () => {
            await simulationsQuery.refetch();
          }}
          title="Simulations could not be loaded"
        />
      ) : null}
      {simulationsQuery.isSuccess ? (
        <TableOfSimulationsForVariant
          idOfProject={idOfProject}
          idOfPrototype={idOfPrototype}
          idOfVariant={idOfVariant}
          simulations={simulationsQuery.data}
        />
      ) : null}
    </Section>
  );
};

export { SectionOfSimulationsForVariant };
