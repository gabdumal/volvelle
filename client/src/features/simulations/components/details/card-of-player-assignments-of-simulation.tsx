import { IconUsers } from "@tabler/icons-react";

import type { parseConfigurationOfSimulation } from "@/features/simulations/api/schemas-of-simulation";

import { RowOfSimulationProperty } from "@/features/simulations/components/details/row-of-simulation-property";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";

interface PropsOfCardOfPlayerAssignmentsOfSimulation {
  configuration: NonNullable<ReturnType<typeof parseConfigurationOfSimulation>> | null;
}

const CardOfPlayerAssignmentsOfSimulation = ({
  configuration,
}: PropsOfCardOfPlayerAssignmentsOfSimulation) => (
  <Card size="sm">
    <CardHeader>
      <CardTitle>Player assignments</CardTitle>
    </CardHeader>
    <CardContent>
      {configuration ? (
        <div className="flex flex-col gap-2 text-sm">
          {configuration.assignments.map((assignment) => (
            <RowOfSimulationProperty
              key={assignment.numberOfPlayer}
              label={`Player ${assignment.numberOfPlayer}`}
              value={assignment.registeredAgentName}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          description="The saved player-to-agent assignments could not be read."
          icon={<IconUsers />}
          title="Assignments unavailable"
          variant="danger"
        />
      )}
    </CardContent>
  </Card>
);

export { CardOfPlayerAssignmentsOfSimulation };
export type { PropsOfCardOfPlayerAssignmentsOfSimulation };
