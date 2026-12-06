import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";
import { ActionsOfSimulationLifecycle } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/actions-of-simulation-lifecycle";
import { Section } from "@/shared/components/layout/section";
import { EMPTY } from "@/shared/lib/utils";

const DESCRIPTIONS_OF_SIMULATION_STATUS: Partial<Record<string, string>> = {
  cancelled: "The simulation was cancelled.",
  cancelling: "Cancellation is in progress.",
  completed: "All requested trials have finished.",
  failed: "The simulation ended because of an error.",
  paused: "Processing is paused. Resume the simulation to continue.",
  pausing: "The simulation is finishing active work before pausing.",
  queued: "Waiting for an available execution slot.",
  running: "The simulation is currently processing trials.",
  stopped: "The simulation was stopped before all requested trials finished.",
  stopping: "The simulation is stopping after active work finishes.",
};

interface PropsOfSectionOfSimulationStatus {
  isPending: boolean;
  onForceStop: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  simulation: DtoOfSimulation;
}

const SectionOfSimulationStatus = ({
  isPending,
  onForceStop,
  onPause,
  onResume,
  onStop,
  simulation,
}: PropsOfSectionOfSimulationStatus) => {
  const description = DESCRIPTIONS_OF_SIMULATION_STATUS[simulation.status] ?? "";

  return (
    <Section title="Status">
      <div className="flex flex-col gap-3">
        <div
          aria-atomic="true"
          aria-live="polite"
          className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2"
        >
          <BadgeForSimulationStatus size="large" status={simulation.status} />
          {description.length > EMPTY ? (
            <p className="min-w-0 text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>

        <ActionsOfSimulationLifecycle
          isPending={isPending}
          onForceStop={onForceStop}
          onPause={onPause}
          onResume={onResume}
          onStop={onStop}
          simulation={simulation}
        />
      </div>
    </Section>
  );
};

export { SectionOfSimulationStatus };
