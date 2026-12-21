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

type StatisticsInSimulationSummary =
  | SummaryOfSimulationForDisplay["participants"][number]
  | SummaryOfSimulationForDisplay["players"][number];

interface PropsOfTableOfSimulationStatistics<TStatistics extends StatisticsInSimulationSummary> {
  ariaLabel: string;
  getNumber: (statistics: TStatistics) => number;
  headerOfEntity: string;
  nameOfEntity: string;
  statistics: readonly TStatistics[];
}

const TableOfSimulationStatistics = <
  TStatistics extends StatisticsInSimulationSummary,
>({
  ariaLabel,
  getNumber,
  headerOfEntity,
  nameOfEntity,
  statistics,
}: PropsOfTableOfSimulationStatistics<TStatistics>) => (
  <Table aria-label={ariaLabel}>
    <TableHeader>
      <TableRow>
        <TableHead>{headerOfEntity}</TableHead>
        <TableHead className="text-right">Wins</TableHead>
        <TableHead className="text-right">First places</TableHead>
        <TableHead className="text-right">Average rank</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      {statistics.map((statisticsOfEntity) => {
        const numberOfEntity = getNumber(statisticsOfEntity);

        return (
          <TableRow key={numberOfEntity}>
            <TableCell className="font-medium whitespace-nowrap">
              {nameOfEntity} <span className="tabular-nums">{numberOfEntity}</span>
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {statisticsOfEntity.countOfWins.toLocaleString()}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {statisticsOfEntity.countOfFirstPlaces.toLocaleString()}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {statisticsOfEntity.averageRank?.toFixed(DECIMAL_PLACES_FOR_AVERAGE_RANK) ?? "—"}
            </TableCell>
          </TableRow>
        );
      })}
    </TableBody>
  </Table>
);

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
          <Section headingLevel="h3" title="By Participant">
            <TableOfSimulationStatistics
              ariaLabel="Simulation results by Participant"
              getNumber={(participant) => participant.numberOfParticipant}
              headerOfEntity="Participant"
              nameOfEntity="Participant"
              statistics={summary.participants}
            />
          </Section>

          <Section headingLevel="h3" title="By Player role">
            <TableOfSimulationStatistics
              ariaLabel="Simulation results by Player role"
              getNumber={(player) => player.numberOfPlayer}
              headerOfEntity="Player role"
              nameOfEntity="Player"
              statistics={summary.players}
            />
          </Section>

          <Section headingLevel="h3" title="Overall">
            <ListOfDescriptionEntries className="flex flex-wrap gap-x-8 gap-y-4" emphasis="value">
              <EntryOfDescriptionList
                className="flex-1 basis-48"
                orientation="vertical"
                term="Average duration"
              >
                <span className="tabular-nums">
                  {typeof summary.averageDurationInMilliseconds === "number"
                    ? `${formatDurationValueInSeconds(summary.averageDurationInMilliseconds)} s`
                    : "—"}
                </span>
              </EntryOfDescriptionList>
              <EntryOfDescriptionList
                className="flex-1 basis-48"
                orientation="vertical"
                term="Average moves"
              >
                <span className="tabular-nums">
                  {summary.averageCountOfMoves?.toFixed(DECIMAL_PLACES_FOR_AVERAGE_MOVES) ?? "—"}
                </span>
              </EntryOfDescriptionList>
              <EntryOfDescriptionList
                className="flex-1 basis-48"
                orientation="vertical"
                term="Trials without unique winner"
              >
                <span className="tabular-nums">
                  {summary.countOfTrialsWithoutUniqueWinner.toLocaleString()}
                </span>
              </EntryOfDescriptionList>
            </ListOfDescriptionEntries>
          </Section>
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
