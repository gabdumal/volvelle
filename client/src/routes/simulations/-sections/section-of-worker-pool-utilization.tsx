import type { ResponseOfSimulationQueueStatus_Serialize } from "@/shared/api/generated/simulations/commands";
import type { StateOfQuery } from "@/shared/query/state-of-query";

import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Section } from "@/shared/components/layout/section";
import { StatusOfProgress } from "@/shared/components/status-of-progress";

type StateOfSimulationQueueStatus = StateOfQuery<ResponseOfSimulationQueueStatus_Serialize>;

interface PropsOfSectionOfWorkerPoolUtilization {
  onRetry: () => Promise<void>;
  stateOfQueueStatus: StateOfSimulationQueueStatus;
}

export const SectionOfWorkerPoolUtilization = ({
  onRetry,
  stateOfQueueStatus,
}: PropsOfSectionOfWorkerPoolUtilization) => {
  const content = (() => {
    switch (stateOfQueueStatus.kind) {
      case "loading":
        return <StateOfPendingContent label="Loading worker-pool status…" tone="muted" />;

      case "error":
        return (
          <StateOfDataLoadingError
            description="Queue status could not be loaded. Check the application status and try again."
            error={stateOfQueueStatus.error}
            headingLevel="h3"
            onRetry={onRetry}
            title="Queue status unavailable"
          />
        );

      case "data":
        return (
          <>
            {typeof stateOfQueueStatus.refreshError !== "undefined" && (
              <DataRefreshWarning
                error={stateOfQueueStatus.refreshError}
                headingLevel="h3"
                onRetry={onRetry}
              />
            )}

            <StatusOfProgress
              concludedTerm="occupied"
              countOfAll={stateOfQueueStatus.data.workerPoolCapacity}
              countOfConcluded={stateOfQueueStatus.data.countOfLeasedWorkers}
              nameOfResource="slots"
            />
          </>
        );

      case "idle":
      default:
        throw new Error("Unexpected worker-pool query state.", { cause: stateOfQueueStatus });
    }
  })();

  return <Section title="Worker-pool">{content}</Section>;
};
