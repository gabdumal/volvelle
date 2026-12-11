import type { ResponseOfSimulationSummary } from "@/shared/api/generated/simulations/commands";

import { EMPTY } from "@/shared/lib/utils";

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

export { countOfResolvedTrials };
