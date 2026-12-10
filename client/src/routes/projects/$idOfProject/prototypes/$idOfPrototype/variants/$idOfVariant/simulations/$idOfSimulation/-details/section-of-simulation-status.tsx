import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";

import { BadgeForSimulationStatus } from "@/features/simulations/views/badge-for-simulation-status";
import { getPresentationOfSimulationStatus } from "@/features/simulations/views/presentations-of-simulation-status";
import { ActionsOfSimulationLifecycle } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/actions-of-simulation-lifecycle";
import { Feedback } from "@/shared/components/feedback/feedback";
import { Section } from "@/shared/components/layout/section";

interface PropsOfStatusOfSimulation {
  simulation: ResponseOfSimulationDetails;
}

const StatusOfSimulation = ({ simulation }: PropsOfStatusOfSimulation) => {
  const { description } = getPresentationOfSimulationStatus(simulation.status);

  return (
    <div
      aria-atomic="true"
      aria-live="polite"
      className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2"
      role="status"
    >
      <BadgeForSimulationStatus size="large" status={simulation.status} />
      <p className="min-w-0 text-sm text-muted-foreground">{description}</p>
    </div>
  );
};

interface ErrorOfLifecycleAction {
  action: "Force stop" | "Pause" | "Resume" | "Stop";
  error: Error;
}

interface PropsOfSectionOfSimulationStatus extends PropsOfStatusOfSimulation {
  errorOfLifecycleAction?: ErrorOfLifecycleAction | null;
  isPending: boolean;
  onForceStop: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
}

const SectionOfSimulationStatus = ({
  errorOfLifecycleAction = null,
  isPending,
  onForceStop,
  onPause,
  onResume,
  onStop,
  simulation,
}: PropsOfSectionOfSimulationStatus) => (
  <Section title="Status">
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <StatusOfSimulation simulation={simulation} />

      <ActionsOfSimulationLifecycle
        isPending={isPending}
        onForceStop={onForceStop}
        onPause={onPause}
        onResume={onResume}
        onStop={onStop}
        simulation={simulation}
      />
    </div>

    {errorOfLifecycleAction === null ? null : (
      <Feedback
        assertive
        border="simple"
        description="The operation could not be completed. Check the current simulation status before trying again."
        error={errorOfLifecycleAction.error}
        headingLevel="h3"
        title={`${errorOfLifecycleAction.action} failed`}
        tone="destructive"
      />
    )}
  </Section>
);

export { SectionOfSimulationStatus };
