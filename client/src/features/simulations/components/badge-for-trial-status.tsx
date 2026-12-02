import { Badge } from "@/shared/components/ui/badge";

const LABELS_OF_TRIAL_STATUS: Record<string, string> = {
  cancelled: "Cancelled",
  completed: "Completed",
  failed: "Failed",
  pending: "Pending",
  running: "Running",
  skipped: "Skipped",
  truncated: "Truncated",
};

const BadgeForTrialStatus = ({ status }: { status: string }) => {
  let variant: "default" | "destructive" | "outline" | "secondary" = "outline";
  if (status === "failed" || status === "cancelled") {
    variant = "destructive";
  } else if (status === "completed") {
    variant = "secondary";
  } else if (status === "running") {
    variant = "default";
  }

  return <Badge variant={variant}>{LABELS_OF_TRIAL_STATUS[status] ?? status}</Badge>;
};

export { BadgeForTrialStatus, LABELS_OF_TRIAL_STATUS };
