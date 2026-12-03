import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { BadgeForSimulationStatus } from "@/features/simulations/components/badge-for-simulation-status";
import { Button } from "@/shared/components/ui/button";

interface PropsOfActionsOfSimulationLifecycle {
  isPending: boolean;
  onForceStop: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  simulation: DtoOfSimulation;
}

const ActionsOfSimulationLifecycle = ({
  isPending,
  onForceStop,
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
  const canForceStop = simulation.status === "stopping";

  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <BadgeForSimulationStatus status={simulation.status} />
        {canPause ? (
          <Button disabled={isPending} onClick={onPause} size="sm" variant="outline">
            Pause
          </Button>
        ) : null}
        {canResume ? (
          <Button disabled={isPending} onClick={onResume} size="sm">
            Resume
          </Button>
        ) : null}
        {canStop ? (
          <Button disabled={isPending} onClick={onStop} size="sm" variant="destructive">
            Stop
          </Button>
        ) : null}
        {canForceStop ? (
          <Button disabled={isPending} onClick={onForceStop} size="sm" variant="destructive">
            Force stop
          </Button>
        ) : null}
      </div>
      {canForceStop ? (
        <p className="text-xs text-muted-foreground">
          Force stop terminates active workers immediately and may discard the current trial$apos;s
          partial trace.
        </p>
      ) : null}
    </div>
  );
};

export { ActionsOfSimulationLifecycle };
export type { PropsOfActionsOfSimulationLifecycle };
