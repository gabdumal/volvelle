import type { ResponseOfSimulationSummary } from "@/shared/api/generated/simulations/commands";
import type { StateOfQuery } from "@/shared/query/state-of-query";

import { ProgressOfSimulation } from "@/features/simulations/views/progress-of-simulation";
import { SectionOfSimulationResults } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/simulations/$idOfSimulation/-details/section-of-simulation-results";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Section } from "@/shared/components/layout/section";

interface PropsOfSectionOfSimulationSummary {
  countOfTrialsRequested: number;
  onRetry: () => Promise<void>;
  stateOfSummary: StateOfQuery<ResponseOfSimulationSummary>;
}

const SectionOfSimulationSummary = ({
  countOfTrialsRequested,
  onRetry,
  stateOfSummary,
}: PropsOfSectionOfSimulationSummary) => {
  switch (stateOfSummary.kind) {
    case "error":
      return (
        <Section headingLevel="h2" title="Trial progress">
          <StateOfDataLoadingError
            description="The simulation summary could not be loaded. Trial progress and results are unavailable."
            error={stateOfSummary.error}
            headingLevel="h3"
            onRetry={onRetry}
            title="Simulation summary unavailable"
          />
        </Section>
      );

    case "loading":
      return (
        <Section headingLevel="h2" title="Trial progress">
          <StateOfPendingContent headingLevel="h3" variant="empty" />
        </Section>
      );

    case "idle":
      return (
        <Section headingLevel="h2" title="Trial progress">
          <p className="text-sm text-muted-foreground">Trial progress is unavailable.</p>
        </Section>
      );

    case "data":
      return (
        <>
          <Section headingLevel="h2" title="Trial progress">
            {typeof stateOfSummary.refreshError === "undefined" ? null : (
              <DataRefreshWarning
                description="The latest simulation summary could not be loaded. Previously loaded progress and results remain visible and may be out of date."
                error={stateOfSummary.refreshError}
                onRetry={onRetry}
              />
            )}
            <ProgressOfSimulation
              countOfTrialsRequested={countOfTrialsRequested}
              summary={stateOfSummary.data}
            />
          </Section>
          <SectionOfSimulationResults summary={stateOfSummary.data} />
        </>
      );

    default: {
      const unhandledState: never = stateOfSummary;
      throw new Error("Unsupported query state.", {
        cause: unhandledState,
      });
    }
  }
};

export { SectionOfSimulationSummary };
