import type { ResponseOfSimulationSummary } from "@/shared/api/generated/simulations/commands";

import { countOfResolvedTrials } from "@/features/simulations/model/utilities-of-simulation";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { StatusOfProgress } from "@/shared/components/status-of-progress";

interface PropsOfProgressOfSimulation {
  countOfTrialsRequested: number;
  summary: ResponseOfSimulationSummary;
}

const ProgressOfSimulation = ({ countOfTrialsRequested, summary }: PropsOfProgressOfSimulation) => {
  const countOfResolved = countOfResolvedTrials(summary);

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
      <StatusOfProgress
        concludedTerm="resolved"
        countOfAll={countOfTrialsRequested}
        countOfConcluded={countOfResolved}
        nameOfResource="trials"
      />

      <ListOfDescriptionEntries
        className="grid-cols-[repeat(auto-fit,minmax(min(100%,6rem),1fr))]"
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
