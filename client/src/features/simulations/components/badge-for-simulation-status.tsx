import { Badge } from "@/shared/components/ui/badge";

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

const BadgeForSimulationStatus = ({ status }: { status: string }) => {
  let variant: "default" | "destructive" | "outline" | "secondary" = "outline";
  if (status === "failed" || status === "cancelled") {
    variant = "destructive";
  } else if (status === "completed") {
    variant = "secondary";
  } else if (status === "running") {
    variant = "default";
  }

  return <Badge variant={variant}>{LABELS_OF_SIMULATION_STATUS[status] ?? status}</Badge>;
};

export { BadgeForSimulationStatus, LABELS_OF_SIMULATION_STATUS };
