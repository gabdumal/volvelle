import type { ResponseOfSimulationSummary } from "@/shared/api/generated/simulations/commands";

import { MILLISECONDS_PER_SECOND } from "@/shared/lib/time";
import { EMPTY, PERCENTAGE_SCALE } from "@/shared/lib/utils";

const DECIMAL_PLACES_FOR_DURATION = 2;
const DECIMAL_PLACES_FOR_PERCENTAGE = 0;

const countOfResolvedTrials = (summary?: ResponseOfSimulationSummary): number => {
  if (typeof summary === "undefined") {
    return EMPTY;
  }

  return (
    summary.countOfCompletedTrials +
    summary.countOfTruncatedTrials +
    summary.countOfCancelledTrials +
    summary.countOfFailedTrials +
    summary.countOfSkippedTrials
  );
};

const percentageOfTotal = (count: number, total: number): number => {
  if (total <= EMPTY) {
    return EMPTY;
  }

  return Math.min(PERCENTAGE_SCALE, Math.max(EMPTY, (count / total) * PERCENTAGE_SCALE));
};

const formatDurationInSeconds = (durationInMilliseconds: number): string =>
  `${(durationInMilliseconds / MILLISECONDS_PER_SECOND).toFixed(DECIMAL_PLACES_FOR_DURATION)} s`;

export {
  countOfResolvedTrials,
  DECIMAL_PLACES_FOR_PERCENTAGE,
  formatDurationInSeconds,
  percentageOfTotal,
};
