import { IconPlus } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { queriesOfSimulation } from "@/features/simulations/api/queries-of-simulation";
import { BadgeForSimulationStatus } from "@/features/simulations/components/badge-for-simulation-status";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Section } from "@/shared/components/layout/section";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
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
      {simulationsQuery.error ? (
        <p className="text-sm text-destructive">
          Could not load simulations: {simulationsQuery.error.message}
        </p>
      ) : null}
      {simulationsQuery.isPending ? (
        <p className="text-sm text-muted-foreground">Loading simulations…</p>
      ) : null}
      {typeof simulationsQuery.data !== "undefined" && simulationsQuery.data.length > EMPTY ? (
        <div className="flex flex-col gap-2">
          {simulationsQuery.data.map((simulation) => (
            <Card key={simulation.id} size="sm">
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{simulation.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {simulation.countOfTrialsRequested.toLocaleString()} trials · Created{" "}
                    {new Date(simulation.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <BadgeForSimulationStatus status={simulation.status} />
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
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : simulationsQuery.isSuccess && (simulationsQuery.data?.length ?? EMPTY) === EMPTY ? (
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
