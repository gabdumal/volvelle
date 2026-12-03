import { IconUsers } from "@tabler/icons-react";

import type { parseConfigurationOfSimulation } from "@/features/simulations/api/schemas-of-simulation";
import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { RowOfSimulationProperty } from "@/features/simulations/components/details/row-of-simulation-property";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { HeadingBlock } from "@/shared/components/layout/heading-block";
import { Section } from "@/shared/components/layout/section";
import { Separator } from "@/shared/components/ui/separator";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfSimulationConfiguration {
  configuration: NonNullable<ReturnType<typeof parseConfigurationOfSimulation>> | null;
  simulation: DtoOfSimulation;
}

const SectionOfSimulationConfiguration = ({
  configuration,
  simulation,
}: PropsOfSectionOfSimulationConfiguration) => (
  <Section headingLevel="h3" title="Configuration">
    <div className="grid min-w-0 gap-6 @md/page:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <HeadingBlock level="h4" title="Simulation" />
        <div className="flex min-w-0 flex-col gap-2 text-sm">
          <RowOfSimulationProperty
            label="Game"
            value={configuration?.variant?.metadataOfGame?.name ?? "Unavailable"}
          />
          <RowOfSimulationProperty
            label="Trials"
            value={simulation.countOfTrialsRequested.toLocaleString()}
            valueClassName="tabular-nums"
          />
          <RowOfSimulationProperty
            label="Max. turns per player"
            value={configuration?.maxTurnsPerPlayer?.toLocaleString() ?? "No limit"}
          />
          <RowOfSimulationProperty
            label="Effective options"
            orientation="vertical"
            value={
              typeof configuration?.variant?.optionsInEffect === "undefined" ||
              configuration.variant.optionsInEffect.length === EMPTY
                ? "Default game options"
                : configuration.variant.optionsInEffect.join(", ")
            }
          />
          <RowOfSimulationProperty
            label="Ludii version"
            value={configuration?.versionOfLudii ?? "Unavailable"}
          />
          <RowOfSimulationProperty
            label="Java version"
            value={configuration?.versionOfJava ?? "Unavailable"}
          />
        </div>
      </div>

      <Separator className="@md/page:hidden" />
      <Separator className="hidden @md/page:block" orientation="vertical" />

      <div className="flex min-w-0 flex-col gap-3">
        <HeadingBlock level="h4" title="Player assignments" />
        {configuration ? (
          <div className="flex min-w-0 flex-col gap-2 text-sm">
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
      </div>
    </div>
  </Section>
);

export { SectionOfSimulationConfiguration };
export type { PropsOfSectionOfSimulationConfiguration };
