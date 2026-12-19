import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";

import type { ResponseOfSimulationSummary } from "@/shared/api/generated/simulations/commands";

import { ProgressOfSimulation } from "@/features/simulations/views/progress-of-simulation";
import { SectionOfSimulationResults } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-results";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Section } from "@/shared/components/layout/section";

interface PropsOfSectionOfSimulationSummary {
  onRetry: () => Promise<void>;
  query: UseQueryResult<ResponseOfSimulationSummary>;
}

const SectionOfSimulationSummary = ({ onRetry, query }: PropsOfSectionOfSimulationSummary) => {
  const getContent = (): ReactNode => {
    if (query.data) {
      return (
        <>
          {query.isError ? (
            <DataRefreshWarning
              description="The latest simulation summary could not be loaded. Previously loaded progress and results remain visible and may be out of date."
              error={query.error}
              headingLevel="h3"
              onRetry={onRetry}
            />
          ) : null}
          <ProgressOfSimulation summary={query.data} />
        </>
      );
    }

    if (query.isPending) {
      return <StateOfPendingContent label="Loading trial progress…" tone="muted" />;
    }

    return (
      <StateOfDataLoadingError
        description="The simulation summary could not be loaded. Trial progress and results are unavailable."
        error={query.error}
        headingLevel="h3"
        onRetry={onRetry}
        title="Simulation summary unavailable"
      />
    );
  };

  const content = getContent();

  return (
    <>
      <Section headingLevel="h2" title="Trial progress">
        {content}
      </Section>
      {query.data ? <SectionOfSimulationResults summary={query.data} /> : null}
    </>
  );
};

export { SectionOfSimulationSummary };
