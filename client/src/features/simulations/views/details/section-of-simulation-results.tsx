import type { DtoOfSummaryOfSimulation } from "@/shared/api/generated/simulations/commands";

import { formatDurationInSeconds } from "@/features/simulations/model/utilities-of-simulation";
import { Section } from "@/shared/components/layout/section";
import {
  ItemOfListOfDescriptions,
  ListOfDescriptions,
} from "@/shared/components/resources/list-of-descriptions";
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

interface PropsOfSectionOfSimulationResults {
  summary: DtoOfSummaryOfSimulation;
}

const SectionOfSimulationResults = ({ summary }: PropsOfSectionOfSimulationResults) => (
  <Section headingLevel="h2" title="Results">
    <div className="flex min-w-0 flex-col gap-4">
      <ListOfDescriptions className="grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
        <ItemOfListOfDescriptions orientation="vertical" term="Average duration">
          <span className="tabular-nums">
            {typeof summary.averageDurationInMilliseconds === "number"
              ? formatDurationInSeconds(summary.averageDurationInMilliseconds)
              : "—"}
          </span>
        </ItemOfListOfDescriptions>
        <ItemOfListOfDescriptions orientation="vertical" term="Average moves">
          <span className="tabular-nums">
            {summary.averageCountOfMoves?.toFixed(DECIMAL_PLACES_FOR_AVERAGE_MOVES) ?? "—"}
          </span>
        </ItemOfListOfDescriptions>
        <ItemOfListOfDescriptions orientation="vertical" term="Trials without unique winner">
          <span className="tabular-nums">
            {summary.countOfTrialsWithoutUniqueWinner.toLocaleString()}
          </span>
        </ItemOfListOfDescriptions>
      </ListOfDescriptions>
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
                <TableCell>Player {player.numberOfPlayer}</TableCell>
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
    </div>
  </Section>
);

export { SectionOfSimulationResults };
export type { PropsOfSectionOfSimulationResults };
