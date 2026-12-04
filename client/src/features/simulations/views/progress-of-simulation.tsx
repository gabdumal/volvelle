import type { DtoOfSummaryOfSimulation } from "@/shared/api/generated/simulations/commands";

import {
  DECIMAL_PLACES_FOR_PERCENTAGE,
  countOfResolvedTrials,
  percentageOfTotal,
} from "@/features/simulations/model/utilities-of-simulation";
import { RowOfSimulationProperty } from "@/features/simulations/views/details/row-of-simulation-property";
import { Progress } from "@/shared/components/ui/progress";

interface PropsOfProgressOfSimulation {
  countOfTrialsRequested: number;
  summary: DtoOfSummaryOfSimulation;
}

const ProgressOfSimulation = ({ countOfTrialsRequested, summary }: PropsOfProgressOfSimulation) => {
  const countOfResolved = countOfResolvedTrials(summary);
  const percentageOfResolved = percentageOfTotal(countOfResolved, countOfTrialsRequested);
  const statuses = [
    { label: "Running", value: summary.countOfRunningTrials },
    { label: "Pending", value: summary.countOfPendingTrials },
    { label: "Completed", value: summary.countOfCompletedTrials },
    { label: "Truncated", value: summary.countOfTruncatedTrials },
    { label: "Failed", value: summary.countOfFailedTrials },
    { label: "Cancelled", value: summary.countOfCancelledTrials },
    { label: "Skipped", value: summary.countOfSkippedTrials },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Progress
        aria-label={`${percentageOfResolved.toFixed(DECIMAL_PLACES_FOR_PERCENTAGE)}% of trials resolved`}
        className="w-full"
        value={percentageOfResolved}
      />
      <p className="text-right text-xs text-muted-foreground tabular-nums">
        {countOfResolved.toLocaleString()} / {countOfTrialsRequested.toLocaleString()} resolved
      </p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-x-6 gap-y-3 text-sm">
        {statuses.map(({ label, value }) => (
          <RowOfSimulationProperty
            key={label}
            label={label}
            value={value.toLocaleString()}
            valueClassName="tabular-nums"
          />
        ))}
      </div>
    </div>
  );
};

export { ProgressOfSimulation };
