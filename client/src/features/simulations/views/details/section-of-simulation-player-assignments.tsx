import { IconUsers } from "@tabler/icons-react";

import type { ConfigurationOfSimulationForDisplay } from "@/features/simulations/data-access/schemas-of-simulation";

import { EmptyState } from "@/shared/components/feedback/empty-state";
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

const ContentOfPlayerAssignments = ({
  configuration,
}: PropsOfSectionOfSimulationPlayerAssignments) => {
  if (configuration === null) {
    return (
      <EmptyState
        appearance="plain"
        description="The saved player-to-agent assignments could not be read."
        icon={<IconUsers />}
        title="Assignments unavailable"
        tone="danger"
      />
    );
  }

  if (configuration.assignments.length === EMPTY) {
    return (
      <EmptyState
        appearance="plain"
        description="No player-to-agent assignments were saved for this simulation."
        icon={<IconUsers />}
        title="No player assignments"
        tone="neutral"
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
          {configuration.assignments.map((assignment) => (
            <TableRow key={assignment.numberOfPlayer}>
              <TableCell className="font-medium whitespace-nowrap">
                Player {assignment.numberOfPlayer}
              </TableCell>
              <TableCell className="min-w-40 whitespace-normal">
                {assignment.registeredAgentName}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {assignment.configuration.maxSecondsPerMove === null
                  ? "Default"
                  : `${assignment.configuration.maxSecondsPerMove.toLocaleString()} s`}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {assignment.configuration.maxIterationsPerMove?.toLocaleString() ?? "Default"}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {assignment.configuration.maxSearchDepthPerMove?.toLocaleString() ?? "Default"}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {assignment.configuration.leniency?.toLocaleString() ?? "Default"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

const SectionOfSimulationPlayerAssignments = ({
  configuration,
}: PropsOfSectionOfSimulationPlayerAssignments) => (
  <Section
    headingLevel="h2"
    subtitle="Default means no override was saved; the agent or Ludii runtime supplies the value."
    title="Player assignments"
  >
    <ContentOfPlayerAssignments configuration={configuration} />
  </Section>
);

export { SectionOfSimulationPlayerAssignments };
export type { PropsOfSectionOfSimulationPlayerAssignments };
