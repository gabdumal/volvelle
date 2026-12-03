import type { DtoOfSummaryOfSimulation } from "@/shared/api/generated/simulations/commands";

import { RowOfSimulationProperty } from "@/features/simulations/components/details/row-of-simulation-property";
import { formatDurationInSeconds } from "@/features/simulations/utilities-of-simulation";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

const DECIMAL_PLACES_FOR_AVERAGE_MOVES = 1;
const DECIMAL_PLACES_FOR_AVERAGE_RANK = 2;

interface PropsOfCardOfAggregateResultsOfSimulation {
  summary: DtoOfSummaryOfSimulation;
}

const CardOfAggregateResultsOfSimulation = ({
  summary,
}: PropsOfCardOfAggregateResultsOfSimulation) => (
  <Card size="sm">
    <CardHeader>
      <CardTitle>Results</CardTitle>
    </CardHeader>
    <CardContent className="flex flex-col gap-3">
      <div className="grid gap-3 text-sm sm:grid-cols-3">
        <RowOfSimulationProperty
          label="Average duration"
          value={
            typeof summary.averageDurationInMilliseconds === "number"
              ? formatDurationInSeconds(summary.averageDurationInMilliseconds)
              : "—"
          }
        />
        <RowOfSimulationProperty
          label="Average moves"
          value={summary.averageCountOfMoves?.toFixed(DECIMAL_PLACES_FOR_AVERAGE_MOVES) ?? "—"}
        />
        <RowOfSimulationProperty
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
);

export { CardOfAggregateResultsOfSimulation };
export type { PropsOfCardOfAggregateResultsOfSimulation };
