import type { ReactNode } from "react";

import { IconUsers } from "@tabler/icons-react";

import type { ConfigurationOfSimulationForDisplay } from "@/features/simulations/data-access/schemas-of-simulation";

import { Feedback } from "@/shared/components/feedback/feedback";
import { Section } from "@/shared/components/layout/section";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfSimulationPlayerAssignments {
  configuration: ConfigurationOfSimulationForDisplay | null;
}

const renderPlayerAssignmentValue = (value: number | null | undefined, suffix = ""): ReactNode =>
  typeof value === "number" ? (
    <>
      <span className="tabular-nums">{value.toLocaleString()}</span>
      {suffix}
    </>
  ) : (
    "—"
  );

const PlayerAssignmentsOfSimulation = ({
  configuration,
}: PropsOfSectionOfSimulationPlayerAssignments) => {
  if (configuration === null) {
    return (
      <Feedback
        assertive={false}
        border="simple"
        description="The saved player-to-agent assignments could not be read."
        headingLevel="h3"
        icon={<IconUsers aria-hidden="true" />}
        title="Assignments unavailable"
        tone="destructive"
      />
    );
  }

  if (configuration.assignments.length === EMPTY) {
    return (
      <Feedback
        assertive={false}
        border="simple"
        description="No player-to-agent assignments were saved for this simulation."
        headingLevel="h3"
        icon={<IconUsers />}
        title="No player assignments"
        tone="muted"
      />
    );
  }

  return (
    <div className="min-w-0">
      <Table aria-label="Player assignments" className="min-w-[56rem]">
        <TableHeader>
          <TableRow>
            <TableHead>Player</TableHead>
            <TableHead>Agent</TableHead>
            <TableHead className="text-right">Seconds / move</TableHead>
            <TableHead className="text-right">Iterations / move</TableHead>
            <TableHead className="text-right">Search depth</TableHead>
            <TableHead className="text-right">Leniency</TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          {configuration.assignments.map((assignment) => {
            const { defaultsOfAgent } = assignment;

            return (
              <TableRow key={assignment.numberOfPlayer}>
                <TableCell className="font-medium whitespace-nowrap">
                  Player <span className="tabular-nums">{assignment.numberOfPlayer}</span>
                </TableCell>
                <TableCell className="min-w-40 whitespace-normal">
                  {assignment.registeredAgentName}
                </TableCell>
                <TableCell className="text-right">
                  {renderPlayerAssignmentValue(
                    assignment.configuration.maxSecondsPerMove ??
                      defaultsOfAgent?.maxSecondsPerMove,
                    " s",
                  )}
                </TableCell>
                <TableCell className="text-right">
                  {renderPlayerAssignmentValue(
                    assignment.configuration.maxIterationsPerMove ??
                      defaultsOfAgent?.maxIterationsPerMove,
                  )}
                </TableCell>
                <TableCell className="text-right">
                  {renderPlayerAssignmentValue(
                    assignment.configuration.maxSearchDepthPerMove ??
                      defaultsOfAgent?.maxSearchDepthPerMove,
                  )}
                </TableCell>
                <TableCell className="text-right">
                  {renderPlayerAssignmentValue(
                    assignment.configuration.leniency ?? defaultsOfAgent?.leniency,
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
};

const SectionOfSimulationPlayerAssignments = ({
  configuration,
}: PropsOfSectionOfSimulationPlayerAssignments) => (
  <Section headingLevel="h2" title="Player assignments">
    <PlayerAssignmentsOfSimulation configuration={configuration} />
  </Section>
);

export { SectionOfSimulationPlayerAssignments };
