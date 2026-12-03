import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { BadgeForSimulationStatus } from "@/features/simulations/components/badge-for-simulation-status";
import { Button } from "@/shared/components/ui/button";

interface PropsOfActionsOfSimulationLifecycle {
  isPending: boolean;
  onCancel: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  simulation: DtoOfSimulation;
}

const ActionsOfSimulationLifecycle = ({
  isPending,
  onCancel,
  onPause,
  onResume,
  onStop,
  simulation,
}: PropsOfActionsOfSimulationLifecycle) => {
  const canPause = simulation.status === "running";
  const canResume = simulation.status === "paused";
  const canStop =
    simulation.status === "queued" ||
    simulation.status === "running" ||
    simulation.status === "pausing" ||
    simulation.status === "paused";
  const canCancel =
    simulation.status === "queued" ||
    simulation.status === "running" ||
    simulation.status === "pausing" ||
    simulation.status === "stopping" ||
    simulation.status === "paused";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <BadgeForSimulationStatus status={simulation.status} />
      {canPause ? (
        <Button disabled={isPending} onClick={onPause} size="xs" variant="outline">
          Pause
        </Button>
      ) : null}
      {canResume ? (
        <Button disabled={isPending} onClick={onResume} size="xs">
          Resume
        </Button>
      ) : null}
      {canStop ? (
        <Button disabled={isPending} onClick={onStop} size="xs" variant="outline">
          Stop
        </Button>
      ) : null}
      {canCancel ? (
        <Button disabled={isPending} onClick={onCancel} size="xs" variant="destructive">
          Cancel
        </Button>
      ) : null}
    </div>
  );
};

export { ActionsOfSimulationLifecycle };
export type { PropsOfActionsOfSimulationLifecycle };
