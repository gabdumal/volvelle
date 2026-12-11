import type { ResponseOfSimulationSummary } from "@/shared/api/generated/simulations/commands";

import {
  DECIMAL_PLACES_FOR_PERCENTAGE,
  countOfResolvedTrials,
  percentageOfTotal,
} from "@/features/simulations/model/utilities-of-simulation";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { Progress } from "@/shared/components/ui/progress";

interface PropsOfProgressOfSimulation {
  countOfTrialsRequested: number;
  summary: ResponseOfSimulationSummary;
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

      <ListOfDescriptionEntries className="grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))]">
        {statuses.map(({ label, value }) => (
          <EntryOfDescriptionList key={label} orientation="vertical" term={label}>
            <span className="tabular-nums">{value.toLocaleString()}</span>
          </EntryOfDescriptionList>
        ))}
      </ListOfDescriptionEntries>
    </div>
  );
};

export { ProgressOfSimulation };
