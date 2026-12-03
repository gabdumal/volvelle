import type { DtoOfSummaryOfSimulation } from "@/shared/api/generated/simulations/commands";

import { ProgressOfSimulation } from "@/features/simulations/components/progress-of-simulation";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Skeleton } from "@/shared/components/ui/skeleton";

interface PropsOfCardOfTrialProgressOfSimulation {
  countOfTrialsRequested: number;
  isPending: boolean;
  summary: DtoOfSummaryOfSimulation | undefined;
}

interface PropsOfContentOfTrialProgress {
  countOfTrialsRequested: number;
  isPending: boolean;
  summary: DtoOfSummaryOfSimulation | undefined;
}

interface PropsOfRowOfTrialCount {
  count: number;
  label: string;
}

const RowOfTrialCount = ({ count, label }: PropsOfRowOfTrialCount) => (
  <div className="grid grid-cols-2 gap-2">
    <span className="text-muted-foreground">{label}</span>
    <span className="text-end font-medium tabular-nums">{count.toLocaleString()}</span>
  </div>
);

const ContentOfTrialProgress = ({
  countOfTrialsRequested,
  isPending,
  summary,
}: PropsOfContentOfTrialProgress) => {
  if (summary) {
    return (
      <ProgressOfSimulation countOfTrialsRequested={countOfTrialsRequested} summary={summary}>
        <div className="grid auto-cols-auto grid-flow-col grid-rows-7 gap-x-10 gap-y-3 text-sm @sm/page:grid-rows-4 @lg/page:grid-rows-3 @2xl/page:grid-rows-2 @6xl/page:grid-rows-1">
          <RowOfTrialCount count={summary.countOfRunningTrials} label="Running" />
          <RowOfTrialCount count={summary.countOfPendingTrials} label="Pending" />
          <RowOfTrialCount count={summary.countOfCompletedTrials} label="Completed" />
          <RowOfTrialCount count={summary.countOfTruncatedTrials} label="Truncated" />
          <RowOfTrialCount count={summary.countOfFailedTrials} label="Failed" />
          <RowOfTrialCount count={summary.countOfCancelledTrials} label="Cancelled" />
          <RowOfTrialCount count={summary.countOfSkippedTrials} label="Skipped" />
        </div>
      </ProgressOfSimulation>
    );
  }

  if (isPending) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-2 w-full" />
        <Skeleton className="h-4 w-32" />
      </div>
    );
  }

  return <p className="text-sm text-muted-foreground">Trial progress is unavailable.</p>;
};

const CardOfTrialProgressOfSimulation = ({
  countOfTrialsRequested,
  isPending,
  summary,
}: PropsOfCardOfTrialProgressOfSimulation) => (
  <Card size="sm">
    <CardContent>
      <ContentOfTrialProgress
        countOfTrialsRequested={countOfTrialsRequested}
        isPending={isPending}
        summary={summary}
      />
    </CardContent>
  </Card>
);

export { CardOfTrialProgressOfSimulation };
export type { PropsOfCardOfTrialProgressOfSimulation };
