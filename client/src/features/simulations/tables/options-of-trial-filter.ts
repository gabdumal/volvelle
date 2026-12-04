import type { OptionOfSelectWithLabel } from "@/shared/components/collections/select-with-label";

const OPTIONS_OF_TRIAL_STATUS_FILTER: readonly OptionOfSelectWithLabel[] = [
  { label: "All statuses", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Running", value: "running" },
  { label: "Completed", value: "completed" },
  { label: "Truncated", value: "truncated" },
  { label: "Failed", value: "failed" },
  { label: "Cancelled", value: "cancelled" },
  { label: "Skipped", value: "skipped" },
];

export { OPTIONS_OF_TRIAL_STATUS_FILTER };
