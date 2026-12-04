import { useState } from "react";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/components/ui/alert-dialog";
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
  const [isStopConfirmationOpen, setIsStopConfirmationOpen] = useState(false);
  const [isForceStopConfirmationOpen, setIsForceStopConfirmationOpen] = useState(false);

  if (!canPause && !canResume && !canStop && !canForceStop) {
    return null;
  }

  const handleConfirmStop = (): void => {
    onStop();
    setIsStopConfirmationOpen(false);
  };
  const handleConfirmForceStop = (): void => {
    onForceStop();
    setIsForceStopConfirmationOpen(false);
  };

  return (
    <ContainerOfButtons>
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
        <AlertDialog onOpenChange={setIsStopConfirmationOpen} open={isStopConfirmationOpen}>
          <AlertDialogTrigger
            render={
              <Button disabled={isPending} size="sm" variant="destructive">
                Stop
              </Button>
            }
          />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Stop this simulation?</AlertDialogTitle>
              <AlertDialogDescription>
                The simulation will stop without starting further trials. Results already recorded
                will remain available.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isPending}>Go back</AlertDialogCancel>
              <AlertDialogAction
                disabled={isPending}
                onClick={handleConfirmStop}
                variant="destructive"
              >
                Stop simulation
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
      {canForceStop ? (
        <AlertDialog
          onOpenChange={setIsForceStopConfirmationOpen}
          open={isForceStopConfirmationOpen}
        >
          <AlertDialogTrigger
            render={
              <Button disabled={isPending} size="sm" variant="destructive">
                Force stop
              </Button>
            }
          />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Force stop this simulation?</AlertDialogTitle>
              <AlertDialogDescription>
                This terminates active workers immediately and may discard the partial trace from
                the current trial.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isPending}>Go back</AlertDialogCancel>
              <AlertDialogAction
                disabled={isPending}
                onClick={handleConfirmForceStop}
                variant="destructive"
              >
                Force stop
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </ContainerOfButtons>
  );
};

export { ActionsOfSimulationLifecycle };
export type { PropsOfActionsOfSimulationLifecycle };
