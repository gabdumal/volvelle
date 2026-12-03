import { IconHistory } from "@tabler/icons-react";

import type { DtoOfTrial } from "@/shared/api/generated/simulations/commands";

import { parseResultOfTrial } from "@/features/simulations/api/schemas-of-simulation";
import { BadgeForTrialStatus } from "@/features/simulations/components/badge-for-trial-status";
import { formatDurationInSeconds } from "@/features/simulations/utilities-of-simulation";
import { AlertForError } from "@/shared/components/feedback/alert-for-error";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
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

interface PropsOfCardOfTrialHistoryOfSimulation {
  error: unknown;
  isPending: boolean;
  trials: readonly DtoOfTrial[];
}

const CardOfTrialHistoryOfSimulation = ({
  error,
  isPending,
  trials,
}: PropsOfCardOfTrialHistoryOfSimulation) => (
  <Card size="sm">
    <CardHeader>
      <CardTitle>Trial history</CardTitle>
    </CardHeader>
    <CardContent>
      {error === null ? null : (
        <AlertForError
          error={error}
          fallbackDescription="The trial history could not be loaded."
          title="Trial history unavailable"
        />
      )}
      {error === null && isPending ? <Skeleton className="h-24 w-full" /> : null}
      {error === null && !isPending && trials.length === EMPTY ? (
        <EmptyState
          description="Trial records will appear here as the simulation progresses."
          icon={<IconHistory />}
          title="No trials available"
          variant="search"
        />
      ) : null}
      {error === null && !isPending && trials.length > EMPTY ? (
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
              {trials.map((trial) => {
                const result = parseResultOfTrial(trial.resultJson ?? null);
                return (
                  <TableRow key={trial.id}>
                    <TableCell className="tabular-nums">{trial.number.toLocaleString()}</TableCell>
                    <TableCell>
                      <BadgeForTrialStatus status={trial.status} />
                    </TableCell>
                    <TableCell>
                      {typeof result?.numberOfWinningPlayer === "number"
                        ? `Player ${result.numberOfWinningPlayer}`
                        : "—"}
                    </TableCell>
                    <TableCell>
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
      ) : null}
    </CardContent>
  </Card>
);

export { CardOfTrialHistoryOfSimulation };
export type { PropsOfCardOfTrialHistoryOfSimulation };
