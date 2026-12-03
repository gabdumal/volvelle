import type { ReactNode } from "react";

import { cn } from "cn";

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
  showTitle?: boolean;
  summary: DtoOfSummaryOfSimulation | undefined;
}

const ProgressOfSimulation = ({
  children,
  countOfTrialsRequested,
  showTitle = true,
  summary,
}: PropsOfProgressOfSimulation) => {
  const countOfResolved = countOfResolvedTrials(summary);
  const percentageOfResolved = percentageOfTotal(countOfResolved, countOfTrialsRequested);

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          "flex items-center gap-3 text-sm",
          showTitle ? "justify-between" : "justify-end",
        )}
      >
        {showTitle ? <span className="font-medium">Trial progress</span> : null}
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
