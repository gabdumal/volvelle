import { useId, useMemo, useState } from "react";

import type { ResultOfTrialForDisplay } from "@/features/simulations/data-access/schemas-of-simulation";

import { NumberedList } from "@/shared/components/collections/numbered-list";
import { Section } from "@/shared/components/layout/section";
import {
  EntryOfDescriptionList,
  ListOfDescriptionEntries,
} from "@/shared/components/resources/list-of-description-entries";
import { Button } from "@/shared/components/ui/button";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockFooter,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/shared/components/ui/code-block";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { formatDurationValueInSeconds } from "@/shared/lib/time";
import { AT_LEAST_ONE, EMPTY } from "@/shared/lib/utils";

const COUNT_OF_MOVES_TO_SHOW_INITIALLY = 12;
const DECIMAL_PLACES_FOR_RANK = 2;
const INDENT_OF_RESULT_JSON = 2;

interface PropsOfSectionOfTrialResult {
  result: ResultOfTrialForDisplay;
}

interface RowOfParticipantInTrial {
  countOfDecisions: number | null;
  numberOfParticipant: number;
  numbersOfPlayerAtCompletion: number[];
  numbersOfPlayerAtInitialization: number[];
  rank: number | null;
  totalThinkingTimeInMilliseconds: number | null;
}

interface RowOfPlayerInTrial {
  countOfTurns: number | null;
  numberOfPlayer: number;
  rank: number | null;
}

const formatPlayerRoles = (numbersOfPlayer: readonly number[]) =>
  numbersOfPlayer.length > EMPTY
    ? numbersOfPlayer.map((numberOfPlayer) => `Player ${numberOfPlayer}`).join(", ")
    : "—";

const SectionOfTrialResult = ({ result }: PropsOfSectionOfTrialResult) => {
  const [isPayloadExpanded, setIsPayloadExpanded] = useState(false);
  const idOfResultPayload = useId();
  const serializedResult = JSON.stringify(
    JSON.parse(result.jsonOfStoredResult) as unknown,
    null,
    INDENT_OF_RESULT_JSON,
  );
  const decisionsByMove = useMemo(() => {
    const decisions = new Map<number, typeof result.decisionsOfParticipants>();
    result.decisionsOfParticipants.forEach((decision) => {
      const decisionsForMove = decisions.get(decision.moveIndex);
      if (decisionsForMove) {
        decisionsForMove.push(decision);
      } else {
        decisions.set(decision.moveIndex, [decision]);
      }
    });
    return decisions;
  }, [result.decisionsOfParticipants]);
  const rowsOfParticipants = useMemo(() => {
    const rowsByParticipantNumber = new Map<number, RowOfParticipantInTrial>();
    const getRow = (numberOfParticipant: number): RowOfParticipantInTrial => {
      const existingRow = rowsByParticipantNumber.get(numberOfParticipant);
      if (existingRow) {
        return existingRow;
      }
      const newRow: RowOfParticipantInTrial = {
        countOfDecisions: null,
        numberOfParticipant,
        numbersOfPlayerAtCompletion: [],
        numbersOfPlayerAtInitialization: [],
        rank: null,
        totalThinkingTimeInMilliseconds: null,
      };
      rowsByParticipantNumber.set(numberOfParticipant, newRow);
      return newRow;
    };

    for (const ranking of result.rankingOfParticipants) {
      getRow(ranking.numberOfParticipant).rank = ranking.rank;
    }
    for (const timing of result.timingsOfParticipants) {
      const row = getRow(timing.numberOfParticipant);
      row.countOfDecisions = timing.countOfDecisions;
      row.totalThinkingTimeInMilliseconds = timing.totalThinkingTimeInMilliseconds;
    }
    for (const mapping of result.mappingsOfPlayersToParticipantsAtInitialization) {
      const numbersOfPlayer = getRow(mapping.numberOfParticipant).numbersOfPlayerAtInitialization;
      if (!numbersOfPlayer.includes(mapping.numberOfPlayer)) {
        numbersOfPlayer.push(mapping.numberOfPlayer);
      }
    }
    for (const mapping of result.mappingsOfPlayersToParticipantsAtCompletion) {
      const numbersOfPlayer = getRow(mapping.numberOfParticipant).numbersOfPlayerAtCompletion;
      if (!numbersOfPlayer.includes(mapping.numberOfPlayer)) {
        numbersOfPlayer.push(mapping.numberOfPlayer);
      }
    }

    return [...rowsByParticipantNumber.values()].sort(
      (rowA, rowB) => rowA.numberOfParticipant - rowB.numberOfParticipant,
    );
  }, [
    result.mappingsOfPlayersToParticipantsAtCompletion,
    result.mappingsOfPlayersToParticipantsAtInitialization,
    result.rankingOfParticipants,
    result.timingsOfParticipants,
  ]);
  const rowsOfPlayers = useMemo(() => {
    const rowsByPlayerNumber = new Map<number, RowOfPlayerInTrial>();
    const getRow = (numberOfPlayer: number): RowOfPlayerInTrial => {
      const existingRow = rowsByPlayerNumber.get(numberOfPlayer);
      if (existingRow) {
        return existingRow;
      }
      const newRow: RowOfPlayerInTrial = {
        countOfTurns: null,
        numberOfPlayer,
        rank: null,
      };
      rowsByPlayerNumber.set(numberOfPlayer, newRow);
      return newRow;
    };

    for (const ranking of result.ranking) {
      getRow(ranking.numberOfPlayer).rank = ranking.rank;
    }
    for (const turns of result.turnsOfPlayers) {
      getRow(turns.numberOfPlayer).countOfTurns = turns.countOfTurns;
    }

    return [...rowsByPlayerNumber.values()].sort(
      (rowA, rowB) => rowA.numberOfPlayer - rowB.numberOfPlayer,
    );
  }, [result.ranking, result.turnsOfPlayers]);

  return (
    <>
      <Section title="Details">
        <ListOfDescriptionEntries>
          <EntryOfDescriptionList term="Duration">
            <span className="tabular-nums">
              {formatDurationValueInSeconds(result.durationInMilliseconds)} s
            </span>
          </EntryOfDescriptionList>
          <EntryOfDescriptionList term="Moves">
            <span className="tabular-nums">{result.serializedMoves.length.toLocaleString()}</span>
          </EntryOfDescriptionList>
          <EntryOfDescriptionList term="Setup moves">
            <span className="tabular-nums">{result.countOfSetupMoves.toLocaleString()}</span>
          </EntryOfDescriptionList>
          <EntryOfDescriptionList term="Playout moves">
            <span className="tabular-nums">{result.countOfPlayoutMoves.toLocaleString()}</span>
          </EntryOfDescriptionList>
          <EntryOfDescriptionList term="Termination">
            {result.terminationReason}
          </EntryOfDescriptionList>
          {result.endType === null ? null : (
            <EntryOfDescriptionList term="End type">{result.endType}</EntryOfDescriptionList>
          )}
        </ListOfDescriptionEntries>
      </Section>

      {rowsOfParticipants.length > EMPTY ? (
        <Section title="Participants">
          <Table aria-label="Trial results by Participant" className="min-w-[56rem]">
            <TableHeader>
              <TableRow>
                <TableHead>Participant</TableHead>
                <TableHead>Winner</TableHead>
                <TableHead>Player roles at initialization</TableHead>
                <TableHead>Player roles at completion</TableHead>
                <TableHead className="text-right">Rank</TableHead>
                <TableHead className="text-right">Decisions</TableHead>
                <TableHead className="text-right">Thinking time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rowsOfParticipants.map((participant) => (
                <TableRow key={participant.numberOfParticipant}>
                  <TableCell className="font-medium whitespace-nowrap">
                    Participant{" "}
                    <span className="tabular-nums">{participant.numberOfParticipant}</span>
                  </TableCell>
                  <TableCell>
                    {result.numberOfWinningParticipant === participant.numberOfParticipant
                      ? "Yes"
                      : "—"}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {formatPlayerRoles(participant.numbersOfPlayerAtInitialization)}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {formatPlayerRoles(participant.numbersOfPlayerAtCompletion)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {participant.rank?.toFixed(DECIMAL_PLACES_FOR_RANK) ?? "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {participant.countOfDecisions?.toLocaleString() ?? "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">
                    {participant.totalThinkingTimeInMilliseconds === null
                      ? "—"
                      : `${formatDurationValueInSeconds(
                          participant.totalThinkingTimeInMilliseconds,
                        )} s`}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      ) : null}

      {rowsOfPlayers.length > EMPTY ? (
        <Section title="Player roles">
          <Table aria-label="Trial results by Player role">
            <TableHeader>
              <TableRow>
                <TableHead>Player role</TableHead>
                <TableHead className="text-right">Rank</TableHead>
                <TableHead className="text-right">Turns</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rowsOfPlayers.map((player) => (
                <TableRow key={player.numberOfPlayer}>
                  <TableCell className="font-medium whitespace-nowrap">
                    Player <span className="tabular-nums">{player.numberOfPlayer}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {player.rank?.toFixed(DECIMAL_PLACES_FOR_RANK) ?? "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {player.countOfTurns?.toLocaleString() ?? "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      ) : null}

      <Section title="Move history">
        {result.serializedMoves.length === EMPTY ? (
          <p className="text-sm text-muted-foreground">No moves were recorded.</p>
        ) : (
          <NumberedList
            ariaLabel="Move history"
            getKey={(_move, moveIndex) => moveIndex}
            getNumber={(_move, moveIndex) => moveIndex + AT_LEAST_ONE}
            items={result.serializedMoves}
            renderItem={(move, moveIndex) => {
              const decisions = decisionsByMove.get(moveIndex) ?? [];
              return (
                <div className="flex min-w-0 flex-1 flex-col gap-1 self-center">
                  <p className="font-mono text-xs leading-relaxed wrap-break-word">{move}</p>
                  {decisions.map((decision) => (
                    <p className="text-xs text-muted-foreground" key={decision.decisionIndex}>
                      Participant {decision.numberOfParticipant} · Player {decision.numberOfPlayer}
                    </p>
                  ))}
                </div>
              );
            }}
            showMore={{
              countOfInitiallyVisibleItems: COUNT_OF_MOVES_TO_SHOW_INITIALLY,
              labelOfItems: "moves",
            }}
          />
        )}
      </Section>

      <Section title="Payload">
        <CodeBlock size="sm">
          <CodeBlockHeader>
            <CodeBlockTitle>Stored Trial result JSON</CodeBlockTitle>
            <CodeBlockActions>
              <CodeBlockCopyButton value={serializedResult} />
            </CodeBlockActions>
          </CodeBlockHeader>
          <CodeBlockContent
            className={isPayloadExpanded ? "" : "max-h-64 scroll-fade-y overflow-y-hidden"}
            id={idOfResultPayload}
            lineNumbers
            wrap
          >
            {serializedResult}
          </CodeBlockContent>
          <CodeBlockFooter className="justify-center">
            <Button
              aria-controls={idOfResultPayload}
              aria-expanded={isPayloadExpanded}
              onClick={() => {
                setIsPayloadExpanded(!isPayloadExpanded);
              }}
              size="xs"
              variant="ghost"
            >
              {isPayloadExpanded ? "Show less" : "Show more"}
            </Button>
          </CodeBlockFooter>
        </CodeBlock>
      </Section>
    </>
  );
};

export { SectionOfTrialResult };
