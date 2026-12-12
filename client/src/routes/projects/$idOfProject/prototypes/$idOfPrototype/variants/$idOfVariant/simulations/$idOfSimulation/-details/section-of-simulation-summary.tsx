import type { ResponseOfSimulationSummary } from "@/shared/api/generated/simulations/commands";
import type { StateOfQuery } from "@/shared/query/state-of-query";

import { ProgressOfSimulation } from "@/features/simulations/views/progress-of-simulation";
import { SectionOfSimulationResults } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-results";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Section } from "@/shared/components/layout/section";

interface PropsOfSectionOfSimulationSummary {
  onRetry: () => Promise<void>;
  stateOfSummary: StateOfQuery<ResponseOfSimulationSummary>;
}

const SectionOfSimulationSummary = ({
  onRetry,
  stateOfSummary,
}: PropsOfSectionOfSimulationSummary) => {
  const content = (() => {
    switch (stateOfSummary.kind) {
      case "error":
        return {
          content: (
            <StateOfDataLoadingError
              description="The simulation summary could not be loaded. Trial progress and results are unavailable."
              error={stateOfSummary.error}
              headingLevel="h3"
              onRetry={onRetry}
              title="Simulation summary unavailable"
            />
          ),
          sectionOfResults: null,
        };

      case "loading":
        return {
          content: <StateOfPendingContent label="Loading trial progress…" tone="muted" />,
          sectionOfResults: null,
        };

      case "data":
        return {
          content: (
            <>
              {typeof stateOfSummary.refreshError === "undefined" ? null : (
                <DataRefreshWarning
                  description="The latest simulation summary could not be loaded. Previously loaded progress and results remain visible and may be out of date."
                  error={stateOfSummary.refreshError}
                  headingLevel="h3"
                  onRetry={onRetry}
                />
              )}

              <ProgressOfSimulation summary={stateOfSummary.data} />
            </>
          ),
          sectionOfResults: <SectionOfSimulationResults summary={stateOfSummary.data} />,
        };

      case "idle":
      default:
        throw new Error("Unexpected query state.", { cause: stateOfSummary });
    }
  })();

  return (
    <>
      <Section headingLevel="h2" title="Trial progress">
        {content.content}
      </Section>
      {content.sectionOfResults}
    </>
  );
};

export { SectionOfSimulationSummary };
