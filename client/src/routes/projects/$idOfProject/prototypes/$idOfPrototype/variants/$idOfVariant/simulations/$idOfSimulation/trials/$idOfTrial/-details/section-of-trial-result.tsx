import { useId, useState } from "react";

import type { ResultOfTrial } from "@/features/simulations/data-access/schemas-of-simulation";

import { NumberedList } from "@/shared/components/collections/numbered-list";
import { Section } from "@/shared/components/layout/section";
import { EntryOfDescriptionList } from "@/shared/components/resources/list-of-description-entries";
import { SectionOfDetailsOfResource } from "@/shared/components/resources/section-of-details-of-resource";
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
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/shared/components/ui/item";
import { formatDurationValueInSeconds } from "@/shared/lib/time";
import { AT_LEAST_ONE, EMPTY } from "@/shared/lib/utils";

const COUNT_OF_MOVES_TO_SHOW_INITIALLY = 12;
const INDENT_OF_RESULT_JSON = 2;

const SectionOfTrialResult = ({ result }: { result: ResultOfTrial }) => {
  const [isPayloadExpanded, setIsPayloadExpanded] = useState(false);
  const idOfResultPayload = useId();
  const serializedResult = JSON.stringify(result, null, INDENT_OF_RESULT_JSON);

  return (
    <>
      <SectionOfDetailsOfResource>
        <EntryOfDescriptionList term="Winner">
          {result.numberOfWinningPlayer === null
            ? "None"
            : `Player ${result.numberOfWinningPlayer}`}
        </EntryOfDescriptionList>
        <EntryOfDescriptionList term="Duration">
          {formatDurationValueInSeconds(result.durationInMilliseconds)} s
        </EntryOfDescriptionList>
        <EntryOfDescriptionList term="Moves">
          {result.serializedMoves.length.toLocaleString()}
        </EntryOfDescriptionList>
        <EntryOfDescriptionList term="Setup moves">
          {result.countOfSetupMoves.toLocaleString()}
        </EntryOfDescriptionList>
        <EntryOfDescriptionList term="Playout moves">
          {result.countOfPlayoutMoves.toLocaleString()}
        </EntryOfDescriptionList>
        <EntryOfDescriptionList term="Termination">
          {result.terminationReason}
        </EntryOfDescriptionList>
        {result.endType === null ? null : (
          <EntryOfDescriptionList term="End type">{result.endType}</EntryOfDescriptionList>
        )}
      </SectionOfDetailsOfResource>

      {result.ranking.length > EMPTY ? (
        <Section title="Ranking">
          <ItemGroup className="grid gap-2 sm:grid-cols-2">
            {result.ranking.map(({ numberOfPlayer, rank }) => (
              <Item key={`${numberOfPlayer}-${rank}`} role="listitem" size="sm" variant="outline">
                <ItemContent>
                  <ItemTitle>Player {numberOfPlayer}</ItemTitle>
                  <ItemDescription>Rank {rank}</ItemDescription>
                </ItemContent>
              </Item>
            ))}
          </ItemGroup>
        </Section>
      ) : null}

      {result.turnsOfPlayers.length > EMPTY ? (
        <Section title="Player turns">
          <ItemGroup className="grid gap-2 sm:grid-cols-2">
            {result.turnsOfPlayers.map(({ countOfTurns, numberOfPlayer }) => (
              <Item key={numberOfPlayer} role="listitem" size="sm" variant="outline">
                <ItemContent>
                  <ItemTitle>Player {numberOfPlayer}</ItemTitle>
                  <ItemDescription>{countOfTurns.toLocaleString()} turns</ItemDescription>
                </ItemContent>
              </Item>
            ))}
          </ItemGroup>
        </Section>
      ) : null}

      {result.timingsOfAgents.length > EMPTY ? (
        <Section title="Agent thinking time">
          <ItemGroup className="grid gap-2 sm:grid-cols-2">
            {result.timingsOfAgents.map((timing) => (
              <Item key={timing.slotOfAgent} role="listitem" size="sm" variant="outline">
                <ItemContent>
                  <ItemTitle>Agent slot {timing.slotOfAgent}</ItemTitle>
                  <ItemDescription>
                    {timing.countOfDecisions.toLocaleString()} decisions ·{" "}
                    {formatDurationValueInSeconds(timing.totalThinkingTimeInMilliseconds)} s
                  </ItemDescription>
                </ItemContent>
              </Item>
            ))}
          </ItemGroup>
        </Section>
      ) : null}

      <Section title="Move history">
        {result.serializedMoves.length === EMPTY ? (
          <p className="text-sm text-muted-foreground">No moves were recorded.</p>
        ) : (
          <NumberedList
            ariaLabel="Move history"
            getKey={(_move, index) => index}
            getNumber={(_move, index) => index + AT_LEAST_ONE}
            items={result.serializedMoves}
            renderItem={(move) => (
              <p className="min-w-0 flex-1 self-center font-mono text-sm leading-relaxed wrap-break-word">
                {move}
              </p>
            )}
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
            <CodeBlockTitle>Trial result JSON</CodeBlockTitle>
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
