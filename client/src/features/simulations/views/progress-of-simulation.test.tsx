import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import type { ResponseOfSimulationSummary } from "@/shared/api/generated/simulations/commands";

import { SUMMARY_OF_SIMULATION } from "@/features/simulations/development/fixtures-of-simulation";
import { ProgressOfSimulation } from "@/features/simulations/views/progress-of-simulation";

const COUNT_OF_CANCELLED_TRIALS = 0;
const COUNT_OF_COMPLETED_TRIALS = 3;
const COUNT_OF_FAILED_TRIALS = 1;
const COUNT_OF_PENDING_TRIALS = 4;
const COUNT_OF_RUNNING_TRIALS = 2;
const COUNT_OF_SKIPPED_TRIALS = 1;
const COUNT_OF_TRUNCATED_TRIALS = 1;
const COUNT_OF_TRIALS_REQUESTED = 12;
const EXPECTED_COUNT_OF_RESOLVED_TRIALS = 6;
const EXPECTED_PROGRESS_LABEL = `${EXPECTED_COUNT_OF_RESOLVED_TRIALS} / ${COUNT_OF_TRIALS_REQUESTED} resolved`;

const SUMMARY_OF_PROGRESS = {
  ...SUMMARY_OF_SIMULATION,
  countOfCancelledTrials: COUNT_OF_CANCELLED_TRIALS,
  countOfCompletedTrials: COUNT_OF_COMPLETED_TRIALS,
  countOfFailedTrials: COUNT_OF_FAILED_TRIALS,
  countOfPendingTrials: COUNT_OF_PENDING_TRIALS,
  countOfRunningTrials: COUNT_OF_RUNNING_TRIALS,
  countOfSkippedTrials: COUNT_OF_SKIPPED_TRIALS,
  countOfTrialsRequested: COUNT_OF_TRIALS_REQUESTED,
  countOfTruncatedTrials: COUNT_OF_TRUNCATED_TRIALS,
} satisfies ResponseOfSimulationSummary;

const STATUSES_OF_PROGRESS = [
  { label: "Running", value: String(COUNT_OF_RUNNING_TRIALS) },
  { label: "Pending", value: String(COUNT_OF_PENDING_TRIALS) },
  { label: "Completed", value: String(COUNT_OF_COMPLETED_TRIALS) },
  { label: "Truncated", value: String(COUNT_OF_TRUNCATED_TRIALS) },
  { label: "Failed", value: String(COUNT_OF_FAILED_TRIALS) },
  { label: "Cancelled", value: String(COUNT_OF_CANCELLED_TRIALS) },
  { label: "Skipped", value: String(COUNT_OF_SKIPPED_TRIALS) },
] as const;

describe("ProgressOfSimulation", () => {
  it("uses the requested total and trial-status counts from the summary", () => {
    render(<ProgressOfSimulation summary={SUMMARY_OF_PROGRESS} />);

    expect(screen.getByText(EXPECTED_PROGRESS_LABEL)).toBeInTheDocument();

    for (const { label, value } of STATUSES_OF_PROGRESS) {
      expect(screen.getByText(label).nextElementSibling).toHaveTextContent(value);
    }
  });
});
