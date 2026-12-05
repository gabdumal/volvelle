import type { DtoOfSummaryOfSimulation } from "@/shared/api/generated/simulations/commands";
import type { StateOfQuery } from "@/shared/query/state-of-query";

import { ProgressOfSimulation } from "@/features/simulations/views/progress-of-simulation";
import { DataLoadingErrorState } from "@/shared/components/feedback/states/data-loading-error-state";
import { Section } from "@/shared/components/layout/section";
import { Skeleton } from "@/shared/components/ui/skeleton";

interface PropsOfSectionOfTrialProgressOfSimulation {
  countOfTrialsRequested: number;
  onRetry: () => Promise<void>;
  stateOfSummary: StateOfQuery<DtoOfSummaryOfSimulation>;
}

const SectionOfTrialProgressOfSimulation = ({
  countOfTrialsRequested,
  onRetry,
  stateOfSummary,
}: PropsOfSectionOfTrialProgressOfSimulation) => {
  const contentOfSummary = (() => {
    switch (stateOfSummary.kind) {
      case "error":
        return (
          <DataLoadingErrorState
            description="The simulation results could not be loaded."
            error={stateOfSummary.error}
            onRetry={onRetry}
            title="Results unavailable"
          />
        );

      case "loading":
        return (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-2 w-full" />
            <Skeleton className="h-4 w-32" />
          </div>
        );

      case "idle":
        return <p className="text-sm text-muted-foreground">Trial progress is unavailable.</p>;

      case "data":
        return (
          <ProgressOfSimulation
            countOfTrialsRequested={countOfTrialsRequested}
            summary={stateOfSummary.data}
          />
        );

      default: {
        const unhandledState: never = stateOfSummary;
        throw new Error("Unsupported query state.", {
          cause: unhandledState,
        });
      }
    }
  })();

  return (
    <Section headingLevel="h2" title="Trial progress">
      {contentOfSummary}
    </Section>
  );
};

export { SectionOfTrialProgressOfSimulation };
