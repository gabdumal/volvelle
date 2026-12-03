import type { DtoOfSummaryOfSimulation } from "@/shared/api/generated/simulations/commands";

import { ProgressOfSimulation } from "@/features/simulations/components/progress-of-simulation";
import { AlertForError } from "@/shared/components/feedback/alert-for-error";
import { Section } from "@/shared/components/layout/section";
import { Skeleton } from "@/shared/components/ui/skeleton";

interface PropsOfSectionOfTrialProgressOfSimulation {
  countOfTrialsRequested: number;
  error: unknown;
  isPending: boolean;
  summary: DtoOfSummaryOfSimulation | undefined;
}

const ContentOfTrialProgress = ({
  countOfTrialsRequested,
  error,
  isPending,
  summary,
}: PropsOfSectionOfTrialProgressOfSimulation) => {
  if (typeof summary === "undefined" && error !== null) {
    return (
      <AlertForError
        error={error}
        fallbackDescription="The simulation results could not be loaded."
        title="Results unavailable"
      />
    );
  }

  if (typeof summary === "undefined" && isPending) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-2 w-full" />
        <Skeleton className="h-4 w-32" />
      </div>
    );
  }

  if (typeof summary === "undefined") {
    return <p className="text-sm text-muted-foreground">Trial progress is unavailable.</p>;
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {error === null ? null : (
        <AlertForError
          error={error}
          fallbackDescription="The latest simulation results could not be loaded. Showing the last available results."
          title="Results may be out of date"
        />
      )}
      <ProgressOfSimulation countOfTrialsRequested={countOfTrialsRequested} summary={summary} />
    </div>
  );
};

const SectionOfTrialProgressOfSimulation = (props: PropsOfSectionOfTrialProgressOfSimulation) => (
  <Section headingLevel="h2" title="Trial progress">
    <ContentOfTrialProgress {...props} />
  </Section>
);

export { SectionOfTrialProgressOfSimulation };
export type { PropsOfSectionOfTrialProgressOfSimulation };
