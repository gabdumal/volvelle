import type { ResponseOfSimulationProgress } from "@/shared/api/generated/simulations/commands";

import { EMPTY } from "@/shared/lib/utils";

const countOfResolvedTrials = (progress?: ResponseOfSimulationProgress): number => {
  if (typeof progress === "undefined") {
    return EMPTY;
  }

  return (
    progress.countOfCompletedTrials +
    progress.countOfTruncatedTrials +
    progress.countOfCancelledTrials +
    progress.countOfFailedTrials +
    progress.countOfSkippedTrials
  );
};

export { countOfResolvedTrials };
