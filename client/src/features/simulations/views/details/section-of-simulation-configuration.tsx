import { IconUsers } from "@tabler/icons-react";

import type { parseConfigurationOfSimulation } from "@/features/simulations/data-access/schemas-of-simulation";
import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { RowOfSimulationProperty } from "@/features/simulations/views/details/row-of-simulation-property";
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
  <Section headingLevel="h2" title="Configuration">
    <div className="grid min-w-0 gap-6 @md/page:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <HeadingBlock level="h3" title="Simulation" />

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

      <Separator className="hidden @md/page:block" orientation="vertical" />

      <div className="flex min-w-0 flex-col gap-3">
        <HeadingBlock level="h3" title="Player assignments" />
        {configuration ? (
          <>
            <p className="text-xs text-muted-foreground">
              Default means no override was saved; the agent or Ludii runtime supplies the value.
            </p>
            <div className="flex min-w-0 flex-col divide-y text-sm">
              {configuration.assignments.map((assignment) => (
                <div
                  className="flex min-w-0 flex-col gap-2 py-3 first:pt-0 last:pb-0"
                  key={assignment.numberOfPlayer}
                >
                  <HeadingBlock level="h4" title={`Player ${assignment.numberOfPlayer}`} />
                  <RowOfSimulationProperty label="Agent" value={assignment.registeredAgentName} />
                  <div className="flex min-w-0 flex-col gap-2">
                    <RowOfSimulationProperty
                      label="Maximum seconds per move"
                      value={
                        assignment.configuration.maxSecondsPerMove === null
                          ? "Default"
                          : `${assignment.configuration.maxSecondsPerMove.toLocaleString()} s`
                      }
                    />
                    <RowOfSimulationProperty
                      label="Maximum iterations per move"
                      value={
                        assignment.configuration.maxIterationsPerMove === null
                          ? "Default"
                          : assignment.configuration.maxIterationsPerMove.toLocaleString()
                      }
                    />
                    <RowOfSimulationProperty
                      label="Maximum search depth per move"
                      value={
                        assignment.configuration.maxSearchDepthPerMove === null
                          ? "Default"
                          : assignment.configuration.maxSearchDepthPerMove.toLocaleString()
                      }
                    />
                    <RowOfSimulationProperty
                      label="Leniency"
                      value={
                        assignment.configuration.leniency === null
                          ? "Default"
                          : assignment.configuration.leniency.toLocaleString()
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <EmptyState
            appearance="plain"
            description="The saved player-to-agent assignments could not be read."
            icon={<IconUsers />}
            title="Assignments unavailable"
            tone="danger"
          />
        )}
      </div>
    </div>
  </Section>
);

export { SectionOfSimulationConfiguration };
export type { PropsOfSectionOfSimulationConfiguration };
