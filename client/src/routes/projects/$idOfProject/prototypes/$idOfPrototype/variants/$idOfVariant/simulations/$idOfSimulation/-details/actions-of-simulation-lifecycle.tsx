import { useState } from "react";

import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";

import { capabilitiesOfSimulationStatus } from "@/features/simulations/model/status-of-simulation";
import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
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
  onCancel: () => void;
  onPause: () => void;
  onResume: () => void;
  simulation: ResponseOfSimulationDetails;
}

const ActionsOfSimulationLifecycle = ({
  isPending,
  onCancel,
  onPause,
  onResume,
  simulation,
}: PropsOfActionsOfSimulationLifecycle) => {
  const { canCancel, canPause, canResume, isPausing } = capabilitiesOfSimulationStatus(
    simulation.status,
  );
  const [isCancelConfirmationOpen, setIsCancelConfirmationOpen] = useState(false);

  if (!canPause && !canResume && !canCancel) {
    return null;
  }

  const handleConfirmCancel = (): void => {
    onCancel();
    setIsCancelConfirmationOpen(false);
  };

  return (
    <ContainerOfPills className="w-full">
      {canPause || isPausing ? (
        <Button disabled={isPending || isPausing} onClick={onPause} size="sm" variant="outline">
          {isPausing ? "Pausing…" : "Pause"}
        </Button>
      ) : null}

      {canResume ? (
        <Button disabled={isPending} onClick={onResume} size="sm">
          Resume
        </Button>
      ) : null}

      {canCancel ? (
        <AlertDialog onOpenChange={setIsCancelConfirmationOpen} open={isCancelConfirmationOpen}>
          <AlertDialogTrigger
            render={
              <Button disabled={isPending} size="sm" variant="destructive">
                Cancel
              </Button>
            }
          />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cancel this simulation?</AlertDialogTitle>
              <AlertDialogDescription>
                The simulation is paused and has no active trials. It will be cancelled immediately.
                Completed trial results will remain available.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isPending}>Go back</AlertDialogCancel>
              <AlertDialogAction
                disabled={isPending}
                onClick={handleConfirmCancel}
                variant="destructive"
              >
                Cancel simulation
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </ContainerOfPills>
  );
};

export { ActionsOfSimulationLifecycle };
