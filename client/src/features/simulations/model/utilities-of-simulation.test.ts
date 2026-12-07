import { describe, expect, it } from "vite-plus/test";

import type { ResponseOfSimulationSummary } from "@/shared/api/generated/simulations/commands";

import {
  countOfResolvedTrials,
  formatDurationInSeconds,
  percentageOfTotal,
} from "@/features/simulations/model/utilities-of-simulation";
import { EMPTY, PERCENTAGE_SCALE } from "@/shared/lib/utils";

const COUNT_OF_COMPLETED_TRIALS = 40;
const COUNT_OF_TRUNCATED_TRIALS = 5;
const COUNT_OF_CANCELLED_TRIALS = 2;
const COUNT_OF_FAILED_TRIALS = 1;
const COUNT_OF_SKIPPED_TRIALS = 2;
const COUNT_OF_TOTAL_TRIALS = 100;
const COUNT_OF_RESOLVED_TRIALS = 50;
const PERCENTAGE_OF_HALF = 50;
const PERCENTAGE_OF_COMPLETE = PERCENTAGE_SCALE;
const DURATION_IN_MILLISECONDS = 1_500;
const FORMATTED_DURATION = "1.50 s";
const NEGATIVE_PERCENTAGE = -PERCENTAGE_OF_HALF;

const SUMMARY_OF_SIMULATION: ResponseOfSimulationSummary = {
  averageCountOfMoves: null,
  averageDurationInMilliseconds: null,
  countOfCancelledTrials: COUNT_OF_CANCELLED_TRIALS,
  countOfCompletedTrials: COUNT_OF_COMPLETED_TRIALS,
  countOfFailedTrials: COUNT_OF_FAILED_TRIALS,
  countOfPendingTrials: EMPTY,
  countOfRunningTrials: COUNT_OF_TOTAL_TRIALS - COUNT_OF_RESOLVED_TRIALS,
  countOfSkippedTrials: COUNT_OF_SKIPPED_TRIALS,
  countOfTrialsRequested: COUNT_OF_TOTAL_TRIALS,
  countOfTrialsWithoutUniqueWinner: EMPTY,
  countOfTruncatedTrials: COUNT_OF_TRUNCATED_TRIALS,
  players: [],
};

describe("Simulation progress utilities", () => {
  it("counts every terminal trial state as resolved", () => {
    expect(countOfResolvedTrials(SUMMARY_OF_SIMULATION)).toBe(COUNT_OF_RESOLVED_TRIALS);
  });

  it("uses zero when the summary is not available", () => {
    expect(countOfResolvedTrials()).toBe(EMPTY);
  });

  it("returns a capped percentage and avoids division by zero", () => {
    expect(percentageOfTotal(COUNT_OF_RESOLVED_TRIALS, COUNT_OF_TOTAL_TRIALS)).toBe(
      PERCENTAGE_OF_HALF,
    );
    expect(percentageOfTotal(COUNT_OF_TOTAL_TRIALS, COUNT_OF_RESOLVED_TRIALS)).toBe(
      PERCENTAGE_OF_COMPLETE,
    );
    expect(percentageOfTotal(COUNT_OF_RESOLVED_TRIALS, EMPTY)).toBe(EMPTY);
    expect(percentageOfTotal(NEGATIVE_PERCENTAGE, COUNT_OF_TOTAL_TRIALS)).toBe(EMPTY);
  });

  it("formats durations consistently in seconds", () => {
    expect(formatDurationInSeconds(DURATION_IN_MILLISECONDS)).toBe(FORMATTED_DURATION);
  });
});
