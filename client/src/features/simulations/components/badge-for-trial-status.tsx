import { BadgeForStatus } from "@/features/simulations/components/badge-for-status";

const LABELS_OF_TRIAL_STATUS: Record<string, string> = {
  cancelled: "Cancelled",
  completed: "Completed",
  failed: "Failed",
  pending: "Pending",
  running: "Running",
  skipped: "Skipped",
  truncated: "Truncated",
};

const BadgeForTrialStatus = ({ status }: { status: string }) => (
  <BadgeForStatus label={LABELS_OF_TRIAL_STATUS[status] ?? status} status={status} />
);

export { BadgeForTrialStatus, LABELS_OF_TRIAL_STATUS };
