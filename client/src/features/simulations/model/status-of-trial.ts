type StatusOfTrial =
  | "pending"
  | "running"
  | "completed"
  | "truncated"
  | "cancelled"
  | "failed"
  | "skipped";

const ORDER_OF_TRIAL_STATUS = {
  cancelled: 4,
  completed: 2,
  failed: 5,
  pending: 0,
  running: 1,
  skipped: 6,
  truncated: 3,
} satisfies Record<StatusOfTrial, number>;

const ORDER_OF_TRIAL_STATUS_BY_VALUE: ReadonlyMap<string, number> = new Map(
  Object.entries(ORDER_OF_TRIAL_STATUS),
);

const compareStatusesOfTrial = (statusA: string, statusB: string): number => {
  const orderA = ORDER_OF_TRIAL_STATUS_BY_VALUE.get(statusA) ?? Number.MAX_SAFE_INTEGER;
  const orderB = ORDER_OF_TRIAL_STATUS_BY_VALUE.get(statusB) ?? Number.MAX_SAFE_INTEGER;

  return orderA - orderB || statusA.localeCompare(statusB);
};

export { compareStatusesOfTrial };
