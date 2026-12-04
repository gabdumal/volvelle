import type { DtoOfSummaryOfSimulation } from "@/shared/api/generated/simulations/commands";
import type { StateOfQuery } from "@/shared/query/state-of-query";

import { ProgressOfSimulation } from "@/features/simulations/views/progress-of-simulation";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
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
}: PropsOfSectionOfTrialProgressOfSimulation) => (
  <Section headingLevel="h2" title="Trial progress">
    {stateOfSummary.kind === "error" ? (
      <DataLoadingErrorState
        description="The simulation results could not be loaded."
        error={stateOfSummary.error}
        onRetry={onRetry}
        title="Results unavailable"
      />
    ) : null}
    {stateOfSummary.kind === "loading" ? (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-2 w-full" />
        <Skeleton className="h-4 w-32" />
      </div>
    ) : null}
    {stateOfSummary.kind === "idle" ? (
      <p className="text-sm text-muted-foreground">Trial progress is unavailable.</p>
    ) : null}
    {stateOfSummary.kind === "data" ? (
      <div className="flex min-w-0 flex-col gap-3">
        {stateOfSummary.error === null ? null : (
          <ErrorAlert
            description="The latest simulation results could not be loaded. Showing the last available results."
            error={stateOfSummary.error}
            title="Results may be out of date"
          />
        )}
        <ProgressOfSimulation
          countOfTrialsRequested={countOfTrialsRequested}
          summary={stateOfSummary.data}
        />
      </div>
    ) : null}
  </Section>
);

export { SectionOfTrialProgressOfSimulation };
export type { PropsOfSectionOfTrialProgressOfSimulation };
