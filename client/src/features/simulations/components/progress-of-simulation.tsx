import type { ReactNode } from "react";

import type { DtoOfSummaryOfSimulation } from "@/shared/api/generated/simulations/commands";

import {
  DECIMAL_PLACES_FOR_PERCENTAGE,
  countOfResolvedTrials,
  percentageOfTotal,
} from "@/features/simulations/utilities-of-simulation";
import { Progress } from "@/shared/components/ui/progress";

interface PropsOfProgressOfSimulation {
  children?: ReactNode;
  countOfTrialsRequested: number;
  summary: DtoOfSummaryOfSimulation | undefined;
}

const ProgressOfSimulation = ({
  children,
  countOfTrialsRequested,
  summary,
}: PropsOfProgressOfSimulation) => {
  const countOfResolved = countOfResolvedTrials(summary);
  const percentageOfResolved = percentageOfTotal(countOfResolved, countOfTrialsRequested);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="font-medium">Trial progress</span>
        <span className="text-muted-foreground tabular-nums">
          {countOfResolved.toLocaleString()} / {countOfTrialsRequested.toLocaleString()} resolved
        </span>
      </div>
      <Progress
        aria-label={`${percentageOfResolved.toFixed(DECIMAL_PLACES_FOR_PERCENTAGE)}% of trials resolved`}
        className="w-full"
        value={percentageOfResolved}
      />
      {children}
    </div>
  );
};

export { ProgressOfSimulation };
