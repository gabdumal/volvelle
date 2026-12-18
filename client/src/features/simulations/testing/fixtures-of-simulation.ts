import type { ResponseOfSimulationSummary_Serialize } from "@/shared/api/generated/simulations/commands";

const SUMMARY_OF_SIMULATION = {
  averageCountOfMoves: 24.5,
  averageDurationInMilliseconds: 1250,
  countOfCancelledTrials: 0,
  countOfCompletedTrials: 1,
  countOfFailedTrials: 0,
  countOfPendingTrials: 3,
  countOfRunningTrials: 1,
  countOfSkippedTrials: 0,
  countOfTrialsRequested: 5,
  countOfTrialsWithoutUniqueWinner: 0,
  countOfTruncatedTrials: 0,
  players: [
    {
      averageRank: 1.5,
      countOfCompletedTrials: 1,
      countOfFirstPlaces: 0,
      countOfWins: 0,
      numberOfPlayer: 1,
    },
    {
      averageRank: 1.5,
      countOfCompletedTrials: 1,
      countOfFirstPlaces: 1,
      countOfWins: 1,
      numberOfPlayer: 2,
    },
  ],
} satisfies ResponseOfSimulationSummary_Serialize;

export { SUMMARY_OF_SIMULATION };
