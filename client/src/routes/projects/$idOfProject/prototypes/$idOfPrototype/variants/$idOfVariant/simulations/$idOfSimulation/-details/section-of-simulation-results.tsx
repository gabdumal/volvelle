import type { UseQueryResult } from "@tanstack/react-query";

import type { SummaryOfSimulationForDisplay } from "@/features/simulations/data-access/api-of-simulation";

import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfPendingContent } from "@/shared/components/feedback/states/state-of-pending-content";
import { Section } from "@/shared/components/layout/section";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { formatDurationValueInSeconds } from "@/shared/lib/time";

const DECIMAL_PLACES_FOR_AVERAGE_MOVES = 1;
const DECIMAL_PLACES_FOR_AVERAGE_RANK = 2;

interface PropsOfSectionOfSimulationResults {
  onRetry: () => Promise<void>;
  query: UseQueryResult<SummaryOfSimulationForDisplay>;
}

const SectionOfSimulationResults = ({ onRetry, query }: PropsOfSectionOfSimulationResults) => {
  const getContent = () => {
    if (query.data) {
      const summary = query.data;
      return (
        <>
          {query.isError ? (
            <DataRefreshWarning
              description="The latest simulation results could not be loaded. Previously loaded results remain visible and may be out of date."
              error={query.error}
              headingLevel="h3"
              onRetry={onRetry}
            />
          ) : null}
          <div className="flex min-w-0 flex-col gap-4">
            <ListOfDescriptionEntries className="grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
              <EntryOfDescriptionList orientation="vertical" term="Average duration">
                {typeof summary.averageDurationInMilliseconds === "number" ? (
                  <>
                    <span className="tabular-nums">
                      {formatDurationValueInSeconds(summary.averageDurationInMilliseconds)}
                    </span>
                    {" s"}
                  </>
                ) : (
                  "—"
                )}
              </EntryOfDescriptionList>
              <EntryOfDescriptionList orientation="vertical" term="Average moves">
                <span className="tabular-nums">
                  {summary.averageCountOfMoves?.toFixed(DECIMAL_PLACES_FOR_AVERAGE_MOVES) ?? "—"}
                </span>
              </EntryOfDescriptionList>
              <EntryOfDescriptionList orientation="vertical" term="Trials without unique winner">
                <span className="tabular-nums">
                  {summary.countOfTrialsWithoutUniqueWinner.toLocaleString()}
                </span>
              </EntryOfDescriptionList>
            </ListOfDescriptionEntries>
            <div className="min-w-0">
              <Table aria-label="Simulation results by player">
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
                      <TableCell>
                        Player <span className="tabular-nums">{player.numberOfPlayer}</span>
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {player.countOfWins.toLocaleString()}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {player.countOfFirstPlaces.toLocaleString()}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {player.averageRank?.toFixed(DECIMAL_PLACES_FOR_AVERAGE_RANK) ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="min-w-0">
              <Table aria-label="Simulation results by Participant">
                <TableHeader>
                  <TableRow>
                    <TableHead>Participant</TableHead>
                    <TableHead>Wins</TableHead>
                    <TableHead>First places</TableHead>
                    <TableHead>Average rank</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.participants.map((participant) => (
                    <TableRow key={participant.numberOfParticipant}>
                      <TableCell>
                        Participant{" "}
                        <span className="tabular-nums">{participant.numberOfParticipant}</span>
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {participant.countOfWins.toLocaleString()}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {participant.countOfFirstPlaces.toLocaleString()}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {participant.averageRank?.toFixed(DECIMAL_PLACES_FOR_AVERAGE_RANK) ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </>
      );
    }

    if (query.isPending) {
      return <StateOfPendingContent label="Loading simulation results…" tone="muted" />;
    }

    return (
      <StateOfDataLoadingError
        description="The simulation results could not be loaded."
        error={query.error}
        headingLevel="h3"
        onRetry={onRetry}
        title="Simulation results unavailable"
      />
    );
  };

  return (
    <Section headingLevel="h2" title="Results">
      {getContent()}
    </Section>
  );
};

export { SectionOfSimulationResults };
