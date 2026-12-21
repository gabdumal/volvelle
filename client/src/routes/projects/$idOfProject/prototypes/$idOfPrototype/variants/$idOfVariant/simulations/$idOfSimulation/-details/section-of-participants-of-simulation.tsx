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

interface PropsOfSectionOfParticipantsOfSimulation {
  configurationOfSimulation: ConfigurationOfSimulationForDisplay | null;
}

const ContentOfParticipantsOfSimulation = ({
  configurationOfSimulation,
}: PropsOfSectionOfParticipantsOfSimulation) => {
  if (configurationOfSimulation === null) {
    return (
      <Feedback
        assertive={false}
        border="simple"
        description="The saved participant configuration could not be read."
        headingLevel="h3"
        icon={<IconUsers aria-hidden="true" />}
        title="Participants unavailable"
        tone="destructive"
      />
    );
  }

  if (configurationOfSimulation.participants.length === EMPTY) {
    return (
      <Feedback
        assertive={false}
        border="simple"
        description="No participants were saved for this simulation."
        headingLevel="h3"
        icon={<IconUsers />}
        title="No participants"
        tone="muted"
      />
    );
  }

  return (
    <Table aria-label="Participants" className="min-w-[24rem]">
      <TableHeader>
        <TableRow>
          <TableHead>Participant</TableHead>
          <TableHead>Agent strategy</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {configurationOfSimulation.participants.map((participant) => (
          <TableRow key={participant.numberOfParticipant}>
            <TableCell className="font-medium whitespace-nowrap">
              Participant <span className="tabular-nums">{participant.numberOfParticipant}</span>
            </TableCell>
            <TableCell className="min-w-40 whitespace-normal">
              {participant.registeredAgentStrategyName}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};

const SectionOfParticipantsOfSimulation = ({
  configurationOfSimulation,
}: PropsOfSectionOfParticipantsOfSimulation) => (
  <Section headingLevel="h2" title="Participants">
    <ContentOfParticipantsOfSimulation configurationOfSimulation={configurationOfSimulation} />
  </Section>
);

export { SectionOfParticipantsOfSimulation };
