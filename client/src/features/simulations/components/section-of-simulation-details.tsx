import { useQuery } from "@tanstack/react-query";

import { useLifecycleMutationOfSimulation } from "@/features/simulations/api/mutations-of-simulation";
import {
  queriesOfSimulation,
  shouldPollSimulation,
} from "@/features/simulations/api/queries-of-simulation";
import {
  parseConfigurationOfSimulation,
  parseResultOfTrial,
} from "@/features/simulations/api/schemas-of-simulation";
import { BadgeForSimulationStatus } from "@/features/simulations/components/badge-for-simulation-status";
import { BadgeForTrialStatus } from "@/features/simulations/components/badge-for-trial-status";
import { ProgressIndicator } from "@/shared/components/feedback/progress-indicator";
import { Section } from "@/shared/components/layout/section";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfSectionOfSimulationDetails {
  idOfSimulation: string;
  idOfVariant: string;
}

const MILLISECONDS_PER_SECOND = 1_000;
const PERCENTAGE_SCALE = 100;
const DECIMAL_PLACES_FOR_DURATION = 2;
const DECIMAL_PLACES_FOR_AVERAGE_MOVES = 1;
const DECIMAL_PLACES_FOR_AVERAGE_RANK = 2;
const DECIMAL_PLACES_FOR_PERCENTAGE = 0;

const ProgressCount = ({ count, label }: { label: string; count: number }) => (
  <div className="flex items-baseline justify-between gap-2">
    <span className="text-muted-foreground">{label}</span>
    <span className="font-medium tabular-nums">{count.toLocaleString()}</span>
  </div>
);

const DescriptionRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex min-w-0 items-baseline justify-between gap-3">
    <span className="shrink-0 text-muted-foreground">{label}</span>
    <span className="min-w-0 text-right font-medium break-words">{value}</span>
  </div>
);

const SectionOfSimulationDetails = ({
  idOfSimulation,
  idOfVariant,
}: PropsOfSectionOfSimulationDetails) => {
  const simulationQuery = useQuery(queriesOfSimulation.detail(idOfSimulation));
  const simulation = simulationQuery.data;
  const isPolling = shouldPollSimulation(simulation ?? null);
  const summaryQuery = useQuery(queriesOfSimulation.summary(idOfSimulation, isPolling));
  const trialsQuery = useQuery(queriesOfSimulation.trials(idOfSimulation, isPolling));
  const pauseMutation = useLifecycleMutationOfSimulation("pause", idOfSimulation);
  const resumeMutation = useLifecycleMutationOfSimulation("resume", idOfSimulation);
  const stopMutation = useLifecycleMutationOfSimulation("stop", idOfSimulation);
  const cancelMutation = useLifecycleMutationOfSimulation("cancel", idOfSimulation);

  if (simulationQuery.isPending) {
    return (
      <Section title="Simulation details">
        <p className="text-sm text-muted-foreground">Loading simulation…</p>
      </Section>
    );
  }

  if (simulationQuery.error || !simulation) {
    return (
      <Section title="Simulation details">
        <Alert variant="destructive">
          <AlertTitle>Simulation unavailable</AlertTitle>
          <AlertDescription>{simulationQuery.error.message}</AlertDescription>
        </Alert>
      </Section>
    );
  }

  if (simulation.idOfVariant !== idOfVariant) {
    return (
      <Section title="Simulation details">
        <Alert variant="destructive">
          <AlertTitle>Simulation unavailable</AlertTitle>
          <AlertDescription>
            This simulation does not belong to the requested variant.
          </AlertDescription>
        </Alert>
      </Section>
    );
  }

  const summary = summaryQuery.data;
  const trials = trialsQuery.data ?? [];
  const configuration = parseConfigurationOfSimulation(simulation.configurationJson);
  const countOfResolvedTrials = summary
    ? summary.countOfCompletedTrials +
      summary.countOfTruncatedTrials +
      summary.countOfCancelledTrials +
      summary.countOfFailedTrials +
      summary.countOfSkippedTrials
    : EMPTY;
  const percentageOfResolvedTrials =
    summary && summary.countOfTrialsRequested > EMPTY
      ? Math.min(
          PERCENTAGE_SCALE,
          (countOfResolvedTrials / summary.countOfTrialsRequested) * PERCENTAGE_SCALE,
        )
      : EMPTY;
  const isPendingMutation =
    pauseMutation.isPending ||
    resumeMutation.isPending ||
    stopMutation.isPending ||
    cancelMutation.isPending;
  const canPause = simulation.status === "running";
  const canResume = simulation.status === "paused";
  const canStop = ["queued", "running", "pausing", "paused"].includes(simulation.status);
  const canCancel = ["queued", "running", "pausing", "stopping", "paused"].includes(
    simulation.status,
  );
  const mutationError =
    pauseMutation.error ?? resumeMutation.error ?? stopMutation.error ?? cancelMutation.error;

  return (
    <Section
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <BadgeForSimulationStatus status={simulation.status} />
          {canPause ? (
            <Button
              disabled={isPendingMutation}
              onClick={() => {
                pauseMutation.mutate();
              }}
              size="sm"
              variant="outline"
            >
              Pause
            </Button>
          ) : null}
          {canResume ? (
            <Button
              disabled={isPendingMutation}
              onClick={() => {
                resumeMutation.mutate();
              }}
              size="sm"
            >
              Resume
            </Button>
          ) : null}
          {canStop ? (
            <Button
              disabled={isPendingMutation}
              onClick={() => {
                stopMutation.mutate();
              }}
              size="sm"
              variant="outline"
            >
              Stop
            </Button>
          ) : null}
          {canCancel ? (
            <Button
              disabled={isPendingMutation}
              onClick={() => {
                cancelMutation.mutate();
              }}
              size="sm"
              variant="destructive"
            >
              Cancel
            </Button>
          ) : null}
        </div>
      }
      subtitle={`Created ${new Date(simulation.createdAt).toLocaleString()} · ID ${simulation.id}`}
      title={simulation.name}
    >
      {mutationError ? (
        <Alert variant="destructive">
          <AlertTitle>Action failed</AlertTitle>
          <AlertDescription>{mutationError.message}</AlertDescription>
        </Alert>
      ) : null}
      {simulation.messageOfFailure !== null && simulation.messageOfFailure.length > EMPTY ? (
        <Alert variant="destructive">
          <AlertTitle>Simulation failure</AlertTitle>
          <AlertDescription>{simulation.messageOfFailure}</AlertDescription>
        </Alert>
      ) : null}
      {summaryQuery.error ? (
        <Alert variant="destructive">
          <AlertTitle>Results unavailable</AlertTitle>
          <AlertDescription>{summaryQuery.error.message}</AlertDescription>
        </Alert>
      ) : null}
      {trialsQuery.error ? (
        <Alert variant="destructive">
          <AlertTitle>Trial history unavailable</AlertTitle>
          <AlertDescription>{trialsQuery.error.message}</AlertDescription>
        </Alert>
      ) : null}

      <Card size="sm">
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle>Trial progress</CardTitle>
          <span className="text-sm text-muted-foreground tabular-nums">
            {countOfResolvedTrials.toLocaleString()} /{" "}
            {simulation.countOfTrialsRequested.toLocaleString()} resolved
          </span>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <ProgressIndicator
            label={`${percentageOfResolvedTrials.toFixed(DECIMAL_PLACES_FOR_PERCENTAGE)}% of trials resolved`}
            percentage={percentageOfResolvedTrials}
          />
          {summary ? (
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <ProgressCount count={summary.countOfRunningTrials} label="Running" />
              <ProgressCount count={summary.countOfPendingTrials} label="Pending" />
              <ProgressCount count={summary.countOfCompletedTrials} label="Completed" />
              <ProgressCount count={summary.countOfTruncatedTrials} label="Truncated" />
              <ProgressCount count={summary.countOfFailedTrials} label="Failed" />
              <ProgressCount count={summary.countOfCancelledTrials} label="Cancelled" />
              <ProgressCount count={summary.countOfSkippedTrials} label="Skipped" />
            </div>
          ) : null}
          {typeof summary === "undefined" && summaryQuery.isPending ? (
            <p className="text-sm text-muted-foreground">Loading trial progress…</p>
          ) : null}
          {typeof summary === "undefined" && !summaryQuery.isPending ? (
            <p className="text-sm text-muted-foreground">Trial progress is unavailable.</p>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        <Card size="sm">
          <CardHeader>
            <CardTitle>Configuration</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <DescriptionRow
              label="Game"
              value={configuration?.variant?.metadataOfGame?.name ?? "Unavailable"}
            />
            <DescriptionRow
              label="Trials"
              value={simulation.countOfTrialsRequested.toLocaleString()}
            />
            <DescriptionRow
              label="Maximum turns per player"
              value={configuration?.maxTurnsPerPlayer?.toLocaleString() ?? "No limit"}
            />
            <DescriptionRow
              label="Effective options"
              value={
                typeof configuration?.variant?.optionsInEffect === "undefined" ||
                configuration.variant.optionsInEffect.length === EMPTY
                  ? "Default game options"
                  : configuration.variant.optionsInEffect.join(", ")
              }
            />
            <DescriptionRow
              label="Ludii version"
              value={configuration?.versionOfLudii ?? "Unavailable"}
            />
            <DescriptionRow
              label="Java version"
              value={configuration?.versionOfJava ?? "Unavailable"}
            />
          </CardContent>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardTitle>Player assignments</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            {configuration ? (
              configuration.assignments.map((assignment) => (
                <DescriptionRow
                  key={assignment.numberOfPlayer}
                  label={`Player ${assignment.numberOfPlayer}`}
                  value={assignment.registeredAgentName}
                />
              ))
            ) : (
              <p className="text-muted-foreground">Configuration details are unavailable.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {summary ? (
        <Card size="sm">
          <CardHeader>
            <CardTitle>Results</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <DescriptionRow
                label="Average duration"
                value={
                  typeof summary.averageDurationInMilliseconds === "number"
                    ? `${(summary.averageDurationInMilliseconds / MILLISECONDS_PER_SECOND).toFixed(DECIMAL_PLACES_FOR_DURATION)} s`
                    : "—"
                }
              />
              <DescriptionRow
                label="Average moves"
                value={
                  summary.averageCountOfMoves?.toFixed(DECIMAL_PLACES_FOR_AVERAGE_MOVES) ?? "—"
                }
              />
              <DescriptionRow
                label="Trials without unique winner"
                value={summary.countOfTrialsWithoutUniqueWinner.toLocaleString()}
              />
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Player</TableHead>
                  <TableHead>Wins</TableHead>
                  <TableHead>First places</TableHead>
                  <TableHead>Average rank</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.players.map((player) => (
                  <TableRow key={player.numberOfPlayer}>
                    <TableCell>Player {player.numberOfPlayer}</TableCell>
                    <TableCell>{player.countOfWins.toLocaleString()}</TableCell>
                    <TableCell>{player.countOfFirstPlaces.toLocaleString()}</TableCell>
                    <TableCell>
                      {player.averageRank?.toFixed(DECIMAL_PLACES_FOR_AVERAGE_RANK) ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      <Card size="sm">
        <CardHeader>
          <CardTitle>Trial history</CardTitle>
        </CardHeader>
        <CardContent>
          {trialsQuery.isPending ? (
            <p className="text-sm text-muted-foreground">Loading trials…</p>
          ) : null}
          {!trialsQuery.isPending && trials.length === EMPTY ? (
            <p className="text-sm text-muted-foreground">No trials are available.</p>
          ) : null}
          {!trialsQuery.isPending && trials.length > EMPTY ? (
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
                        <TableCell>
                          {result
                            ? `${(result.durationInMilliseconds / MILLISECONDS_PER_SECOND).toFixed(DECIMAL_PLACES_FOR_DURATION)} s`
                            : "—"}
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
    </Section>
  );
};

export { SectionOfSimulationDetails };
