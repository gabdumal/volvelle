import { BadgeForStatus } from "@/features/simulations/components/badge-for-status";
import { capitalizeFirst } from "@/shared/lib/strings";

const LABELS_OF_SIMULATION_STATUS: Record<string, string> = {
  cancelled: "Cancelled",
  cancelling: "Cancelling",
  completed: "Completed",
  failed: "Failed",
  paused: "Paused",
  pausing: "Pausing",
  queued: "Queued",
  running: "Running",
  stopped: "Stopped",
  stopping: "Stopping",
};

const BadgeForSimulationStatus = ({ status }: { status: string }) => (
  <BadgeForStatus
    label={capitalizeFirst(LABELS_OF_SIMULATION_STATUS[status] ?? status)}
    status={status}
  />
);

export { BadgeForSimulationStatus, LABELS_OF_SIMULATION_STATUS };
