import type { ReactNode } from "react";

import type { ResponseOfSimulationProgress } from "@/shared/api/generated/simulations/commands";

import { ProgressOfSimulation } from "@/features/simulations/views/progress-of-simulation";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Section } from "@/shared/components/layout/section";

interface QueryOfSimulationProgress {
  data: ResponseOfSimulationProgress | undefined;
  error: Error | null;
  isError: boolean;
  isPending: boolean;
}

interface PropsOfSectionOfSimulationProgress {
  countOfTrialsRequested: number;
  onRetry: () => Promise<void>;
  query: QueryOfSimulationProgress;
}

const SectionOfSimulationProgress = ({
  countOfTrialsRequested,
  onRetry,
  query,
}: PropsOfSectionOfSimulationProgress) => {
  const getContent = (): ReactNode => {
    if (query.data) {
      return (
        <>
          {query.isError ? (
            <DataRefreshWarning
              description="The latest trial progress could not be loaded. Previously loaded progress remains visible and may be out of date."
              error={query.error}
              headingLevel="h3"
              onRetry={onRetry}
            />
          ) : null}
          <ProgressOfSimulation
            countOfTrialsRequested={countOfTrialsRequested}
            progress={query.data}
          />
        </>
      );
    }

    if (query.isPending) {
      return <StateOfPendingContent label="Loading trial progress…" tone="muted" />;
    }

    return (
      <StateOfDataLoadingError
        description="Trial progress for this simulation could not be loaded."
        error={query.error}
        headingLevel="h3"
        onRetry={onRetry}
        title="Trial progress unavailable"
      />
    );
  };

  const content = getContent();

  return (
    <Section headingLevel="h2" title="Trial progress">
      {content}
    </Section>
  );
};

export { SectionOfSimulationProgress };
