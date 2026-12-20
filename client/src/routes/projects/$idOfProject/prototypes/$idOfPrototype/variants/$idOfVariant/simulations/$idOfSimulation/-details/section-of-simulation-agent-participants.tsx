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

interface PropsOfSectionOfSimulationAgentParticipants {
  configuration: ConfigurationOfSimulationForDisplay | null;
}

const AgentParticipantsOfSimulation = ({
  configuration,
}: PropsOfSectionOfSimulationAgentParticipants) => {
  if (configuration === null) {
    return (
      <Feedback
        assertive={false}
        border="simple"
        description="The saved Agent participant configuration could not be read."
        headingLevel="h3"
        icon={<IconUsers aria-hidden="true" />}
        title="Agent participants unavailable"
        tone="destructive"
      />
    );
  }

  if (configuration.agents.length === EMPTY) {
    return (
      <Feedback
        assertive={false}
        border="simple"
        description="No Agent participants were saved for this Simulation."
        headingLevel="h3"
        icon={<IconUsers />}
        title="No Agent participants"
        tone="muted"
      />
    );
  }

  return (
    <div className="min-w-0">
      <p className="mb-3 text-sm text-muted-foreground">
        Agent participants retain their identity throughout a Trial. Ludii determines which Player
        role each participant controls, including any role swaps during play.
      </p>
      <Table aria-label="Agent participants" className="min-w-[24rem]">
        <TableHeader>
          <TableRow>
            <TableHead>Agent participant</TableHead>
            <TableHead>Strategy</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {configuration.agents.map((agent) => (
            <TableRow key={agent.numberOfAgent}>
              <TableCell className="font-medium whitespace-nowrap">
                Agent <span className="tabular-nums">{agent.numberOfAgent}</span>
              </TableCell>
              <TableCell className="min-w-40 whitespace-normal">
                {agent.registeredAgentName}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

const SectionOfSimulationAgentParticipants = ({
  configuration,
}: PropsOfSectionOfSimulationAgentParticipants) => (
  <Section headingLevel="h2" title="Agent participants">
    <AgentParticipantsOfSimulation configuration={configuration} />
  </Section>
);

export { SectionOfSimulationAgentParticipants };
