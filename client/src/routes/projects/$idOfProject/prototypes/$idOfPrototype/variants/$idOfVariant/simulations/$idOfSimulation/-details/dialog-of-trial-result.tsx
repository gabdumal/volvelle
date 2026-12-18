import { useQuery } from "@tanstack/react-query";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { parseResultOfTrial } from "@/features/simulations/data-access/schemas-of-simulation";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { useRetryWithFailureTracking } from "@/shared/hooks/use-retry-with-failure-tracking";
import { formatDurationValueInSeconds } from "@/shared/lib/time";
import { AT_LEAST_ONE, EMPTY, INDEX_OF_FIRST } from "@/shared/lib/utils";
import { queryFunctionWithAbort } from "@/shared/query/query-function-with-abort";

const COUNT_OF_MOVES_TO_DISPLAY = 500;
const INDENT_OF_RESULT_JSON = 2;

interface PropsOfDialogOfTrialResult {
  idOfTrial: string | null;
  numberOfTrial: number | null;
  onOpenChange: (open: boolean) => void;
}

const DialogOfTrialResult = ({
  idOfTrial,
  numberOfTrial,
  onOpenChange,
}: PropsOfDialogOfTrialResult) => {
  const queryOfResult = useQuery({
    enabled: idOfTrial !== null,
    queryFn: queryFunctionWithAbort(async () => {
      if (idOfTrial === null) {
        return null;
      }
      return parseResultOfTrial(await apiOfSimulation.getTrialResult(idOfTrial));
    }),
    queryKey: ["simulations", "trial-result", idOfTrial],
    retry: false,
  });
  const retryOfResult = useRetryWithFailureTracking({
    error: queryOfResult.error,
    onRetry: async () => {
      await queryOfResult.refetch({ throwOnError: true });
    },
  });

  const handleRetryOfResult = retryOfResult.retry;
  const result = queryOfResult.data;
  const movesToDisplay =
    result?.serializedMoves.slice(INDEX_OF_FIRST, COUNT_OF_MOVES_TO_DISPLAY) ?? [];
  const occurrencesByMove = new Map<string, number>();
  const movesWithKeys = movesToDisplay.map((move) => {
    const occurrence = occurrencesByMove.get(move) ?? EMPTY;
    occurrencesByMove.set(move, occurrence + AT_LEAST_ONE);
    return { key: `${move}-${occurrence}`, move };
  });

  const renderResultContent = () => {
    if (queryOfResult.isPending) {
      return <p className="text-muted-foreground">Loading Trial result…</p>;
    }

    if (queryOfResult.isError) {
      return (
        <div className="flex flex-col gap-3">
          <p className="text-destructive" role="alert">
            The complete Trial result could not be loaded: {queryOfResult.error.message}
          </p>
          <div>
            <Button
              disabled={retryOfResult.isPending}
              onClick={handleRetryOfResult}
              size="sm"
              variant="outline"
            >
              {retryOfResult.isPending ? "Retrying…" : "Try again"}
            </Button>
          </div>
        </div>
      );
    }

    if (result === null || typeof result === "undefined") {
      return (
        <p className="text-muted-foreground">
          No complete result payload is available for this Trial.
        </p>
      );
    }

    return (
      <div className="flex max-h-[65vh] min-w-0 flex-col gap-5 overflow-y-auto pr-2">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Winner</dt>
            <dd className="font-medium">
              {result.numberOfWinningPlayer === null
                ? "None"
                : `Player ${result.numberOfWinningPlayer}`}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Duration</dt>
            <dd className="font-medium tabular-nums">
              {formatDurationValueInSeconds(result.durationInMilliseconds)} s
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Moves</dt>
            <dd className="font-medium tabular-nums">
              {result.serializedMoves.length.toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Setup moves</dt>
            <dd className="font-medium tabular-nums">
              {result.countOfSetupMoves.toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Playout moves</dt>
            <dd className="font-medium tabular-nums">
              {result.countOfPlayoutMoves.toLocaleString()}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Termination</dt>
            <dd className="font-medium">{result.terminationReason}</dd>
          </div>
          {result.endType === null ? null : (
            <div>
              <dt className="text-muted-foreground">End type</dt>
              <dd className="font-medium">{result.endType}</dd>
            </div>
          )}
        </dl>

        {result.ranking.length > EMPTY ? (
          <section className="flex flex-col gap-2">
            <h3 className="font-medium">Ranking</h3>
            <ul className="grid gap-1 sm:grid-cols-2">
              {result.ranking.map(({ numberOfPlayer, rank }) => (
                <li className="text-sm" key={`${numberOfPlayer}-${rank}`}>
                  Player {numberOfPlayer}: rank {rank}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {result.turnsOfPlayers.length > EMPTY ? (
          <section className="flex flex-col gap-2">
            <h3 className="font-medium">Player turns</h3>
            <ul className="grid gap-1 sm:grid-cols-2">
              {result.turnsOfPlayers.map(({ countOfTurns, numberOfPlayer }) => (
                <li className="text-sm" key={numberOfPlayer}>
                  Player {numberOfPlayer}: {countOfTurns.toLocaleString()} turns
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {result.timingsOfAgents.length > EMPTY ? (
          <section className="flex flex-col gap-2">
            <h3 className="font-medium">Agent thinking time</h3>
            <ul className="grid gap-1 sm:grid-cols-2">
              {result.timingsOfAgents.map((timing) => (
                <li className="text-sm" key={timing.slotOfAgent}>
                  Agent slot {timing.slotOfAgent}: {timing.countOfDecisions.toLocaleString()}
                  decisions, {formatDurationValueInSeconds(
                    timing.totalThinkingTimeInMilliseconds,
                  )}{" "}
                  s
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="flex min-w-0 flex-col gap-2">
          <h3 className="font-medium">Move history</h3>
          {result.serializedMoves.length === EMPTY ? (
            <p className="text-sm text-muted-foreground">No moves were recorded.</p>
          ) : (
            <>
              <ol className="max-h-64 list-inside list-decimal overflow-y-auto rounded-md border p-3">
                {movesWithKeys.map(({ key, move }) => (
                  <li className="py-0.5 font-mono text-xs break-words" key={key}>
                    {move}
                  </li>
                ))}
              </ol>
              {result.serializedMoves.length > movesToDisplay.length ? (
                <p className="text-xs text-muted-foreground">
                  Showing the first {movesToDisplay.length.toLocaleString()} moves. The raw result
                  below contains the complete history.
                </p>
              ) : null}
            </>
          )}
        </section>

        <details className="rounded-md border p-3">
          <summary className="cursor-pointer font-medium">Complete result payload</summary>
          <pre className="mt-3 overflow-x-auto text-xs break-words whitespace-pre-wrap">
            {JSON.stringify(result, null, INDENT_OF_RESULT_JSON)}
          </pre>
        </details>
      </div>
    );
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={idOfTrial !== null}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {numberOfTrial === null ? "Trial result" : `Trial ${numberOfTrial} result`}
          </DialogTitle>
          <DialogDescription>
            The complete result is loaded only when you open an individual Trial.
          </DialogDescription>
        </DialogHeader>
        {renderResultContent()}
      </DialogContent>
    </Dialog>
  );
};

export { DialogOfTrialResult };
