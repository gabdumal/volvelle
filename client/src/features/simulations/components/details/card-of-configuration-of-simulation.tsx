import type { parseConfigurationOfSimulation } from "@/features/simulations/api/schemas-of-simulation";
import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { RowOfSimulationProperty } from "@/features/simulations/components/details/row-of-simulation-property";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfCardOfConfigurationOfSimulation {
  configuration: NonNullable<ReturnType<typeof parseConfigurationOfSimulation>> | null;
  simulation: DtoOfSimulation;
}

const CardOfConfigurationOfSimulation = ({
  configuration,
  simulation,
}: PropsOfCardOfConfigurationOfSimulation) => (
  <Card size="sm">
    <CardHeader>
      <CardTitle>Configuration</CardTitle>
    </CardHeader>
    <CardContent className="flex flex-col gap-2 text-sm">
      <RowOfSimulationProperty
        label="Game"
        value={configuration?.variant?.metadataOfGame?.name ?? "Unavailable"}
      />
      <RowOfSimulationProperty
        label="Trials"
        value={simulation.countOfTrialsRequested.toLocaleString()}
      />
      <RowOfSimulationProperty
        label="Maximum turns per player"
        value={configuration?.maxTurnsPerPlayer?.toLocaleString() ?? "No limit"}
      />
      <RowOfSimulationProperty
        label="Effective options"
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
    </CardContent>
  </Card>
);

export { CardOfConfigurationOfSimulation };
export type { PropsOfCardOfConfigurationOfSimulation };
