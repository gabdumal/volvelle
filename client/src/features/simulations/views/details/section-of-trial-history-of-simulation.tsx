import { IconHistory } from "@tabler/icons-react";

import type { DtoOfTrial } from "@/shared/api/generated/simulations/commands";
import type { StateOfQuery } from "@/shared/query/state-of-query";

import { parseResultOfTrial } from "@/features/simulations/data-access/schemas-of-simulation";
import { formatDurationInSeconds } from "@/features/simulations/model/utilities-of-simulation";
import { BadgeForTrialStatus } from "@/features/simulations/views/badge-for-trial-status";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { DataLoadingErrorState } from "@/shared/components/feedback/states/data-loading-error-state";
import { Section } from "@/shared/components/layout/section";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfTrialHistoryOfSimulation {
  onRetry: () => Promise<void>;
  stateOfTrials: StateOfQuery<DtoOfTrial[]>;
}

const SectionOfTrialHistoryOfSimulation = ({
  onRetry,
  stateOfTrials,
}: PropsOfSectionOfTrialHistoryOfSimulation) => (
  <Section headingLevel="h2" title="Trial history">
    {stateOfTrials.kind === "error" ? (
      <DataLoadingErrorState
        description="The trial history could not be loaded."
        error={stateOfTrials.error}
        onRetry={onRetry}
        title="Trial history unavailable"
      />
    ) : null}
    {stateOfTrials.kind === "loading" ? <Skeleton className="h-24 w-full" /> : null}
    {stateOfTrials.kind === "idle" ? (
      <EmptyState
        appearance="dashed"
        description="Trial records will appear here as the simulation progresses."
        icon={<IconHistory />}
        title="No trials available"
        tone="neutral"
      />
    ) : null}
    {stateOfTrials.kind === "data" ? (
      <>
        {stateOfTrials.error === null ? null : (
          <ErrorAlert
            description="The latest trial history could not be loaded. Showing the last available records."
            error={stateOfTrials.error}
            title="Trial history may be out of date"
          />
        )}
        {stateOfTrials.data.length === EMPTY ? (
          <EmptyState
            appearance="dashed"
            description="Trial records will appear here as the simulation progresses."
            icon={<IconHistory />}
            title="No trials available"
            tone="neutral"
          />
        ) : (
          <div className="max-h-[32rem] overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Trial</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Winner</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stateOfTrials.data.map((trial) => {
                  const result = parseResultOfTrial(trial.resultJson ?? null);
                  return (
                    <TableRow key={trial.id}>
                      <TableCell className="tabular-nums">
                        {trial.number.toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <BadgeForTrialStatus status={trial.status} />
                      </TableCell>
                      <TableCell>
                        {typeof result?.numberOfWinningPlayer === "number"
                          ? `Player ${result.numberOfWinningPlayer}`
                          : "—"}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {result ? formatDurationInSeconds(result.durationInMilliseconds) : "—"}
                      </TableCell>
                      <TableCell className="max-w-72 whitespace-normal">
                        {trial.messageOfFailure ?? result?.terminationReason ?? "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </>
    ) : null}
  </Section>
);

export { SectionOfTrialHistoryOfSimulation };
export type { PropsOfSectionOfTrialHistoryOfSimulation };
