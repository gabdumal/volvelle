import { IconPlus } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { CardForSimulation } from "@/features/simulations/components/card-for-simulation";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { EMPTY } from "@/shared/lib/utils";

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
  const simulations = simulationsQuery.data ?? [];
  const hasSimulations = simulations.length > EMPTY;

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
    >
      {simulationsQuery.isError ? (
        <p className="text-sm text-destructive">
          Could not load simulations: {simulationsQuery.error.message}
        </p>
      ) : null}
      {simulationsQuery.isPending ? (
        <p className="text-sm text-muted-foreground">Loading simulations…</p>
      ) : null}
      {hasSimulations ? (
        <div className="flex flex-col gap-2">
          {simulations.map((simulation) => (
            <CardForSimulation
              actions={
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      params={{
                        idOfProject,
                        idOfPrototype,
                        idOfSimulation: simulation.id,
                        idOfVariant,
                      }}
                      to="/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation"
                    />
                  }
                  size="sm"
                  variant="outline"
                >
                  Open
                </Button>
              }
              description={`Created ${new Date(simulation.createdAt).toLocaleString()}`}
              key={simulation.id}
              simulation={simulation}
            />
          ))}
        </div>
      ) : null}
      {simulationsQuery.isSuccess && !hasSimulations ? (
        <EmptyState
          description="Create a simulation to run repeated trials with explicit player-to-agent assignments."
          icon={<IconPlus />}
          title="No simulations yet"
        />
      ) : null}
    </Section>
  );
};

export { SectionOfSimulationsForVariant };
