import type { ResponseOfSimulationProgress } from "@/shared/api/generated/simulations/commands";

import { countOfResolvedTrials } from "@/features/simulations/model/utilities-of-simulation";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { StatusOfProgress } from "@/shared/components/status-of-progress";

interface PropsOfProgressOfSimulation {
  countOfTrialsRequested: number;
  progress: ResponseOfSimulationProgress;
}

const ProgressOfSimulation = ({
  countOfTrialsRequested,
  progress,
}: PropsOfProgressOfSimulation) => {
  const countOfResolved = countOfResolvedTrials(progress);

  const statuses = [
    { label: "Running", value: progress.countOfRunningTrials },
    { label: "Pending", value: progress.countOfPendingTrials },
    { label: "Completed", value: progress.countOfCompletedTrials },
    { label: "Truncated", value: progress.countOfTruncatedTrials },
    { label: "Failed", value: progress.countOfFailedTrials },
    { label: "Cancelled", value: progress.countOfCancelledTrials },
    { label: "Skipped", value: progress.countOfSkippedTrials },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <StatusOfProgress
        concludedTerm="resolved"
        countOfAll={countOfTrialsRequested}
        countOfConcluded={countOfResolved}
        nameOfResource="trials"
      />

      <ListOfDescriptionEntries
        className="grid-cols-2 @md/page:grid-cols-3 @lg/page:grid-cols-4 @2xl/page:grid-cols-7"
        emphasis="value"
        size="sm"
      >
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
