import { z } from "zod";

const SCHEMA_OF_SIMULATION_CONFIGURATION_FOR_DISPLAY = z
  .object({
    countOfTrialsRequested: z.number().int().positive(),
    maxTurnsPerPlayer: z.number().int().positive().nullable(),
    participants: z.array(
      z
        .object({
          numberOfParticipant: z.number().int().positive(),
          registeredAgentStrategyName: z.string(),
        })
        .strict(),
    ),
    variant: z
      .object({
        contentOfSource: z.string(),
        fingerprint: z.string(),
        fingerprintOfSourceContent: z.string(),
        id: z.string(),
        selections: z.array(
          z
            .object({
              nameOfItem: z.string(),
              nameOfOption: z.string(),
            })
            .strict(),
        ),
      })
      .strict(),
    versionOfJava: z.string(),
    versionOfLudii: z.string(),
  })
  .strict();

type ConfigurationOfSimulationForDisplay = z.infer<
  typeof SCHEMA_OF_SIMULATION_CONFIGURATION_FOR_DISPLAY
>;

const SCHEMA_OF_PLAYER_TO_PARTICIPANT_MAPPING = z
  .object({
    numberOfParticipant: z.number().int().positive(),
    numberOfPlayer: z.number().int().positive(),
  })
  .strict();

const SCHEMA_OF_PLAYER_RANK = z
  .object({
    numberOfPlayer: z.number().int().positive(),
    rank: z.number().positive(),
  })
  .strict();

const SCHEMA_OF_PARTICIPANT_RANK = z
  .object({
    numberOfParticipant: z.number().int().positive(),
    rank: z.number().positive(),
  })
  .strict();

const SCHEMA_OF_DECISION_OF_PARTICIPANT = z
  .object({
    decisionIndex: z.number().int().nonnegative(),
    moveIndex: z.number().int().nonnegative(),
    numberOfParticipant: z.number().int().positive(),
    numberOfPlayer: z.number().int().positive(),
  })
  .strict();

const SCHEMA_OF_TIMING_OF_PARTICIPANT = z
  .object({
    countOfDecisions: z.number().int().nonnegative(),
    numberOfParticipant: z.number().int().positive(),
    totalThinkingTimeInMilliseconds: z.number().int().nonnegative(),
  })
  .strict();

const SCHEMA_OF_RESULT_OF_TRIAL = z
  .object({
    countOfPlayoutMoves: z.number().int().nonnegative(),
    countOfSetupMoves: z.number().int().nonnegative(),
    decisionsOfParticipants: z.array(SCHEMA_OF_DECISION_OF_PARTICIPANT),
    durationInMilliseconds: z.number().int().nonnegative(),
    endType: z.string().nullable(),
    mappingsOfPlayersToParticipantsAtCompletion: z.array(SCHEMA_OF_PLAYER_TO_PARTICIPANT_MAPPING),
    mappingsOfPlayersToParticipantsAtInitialization: z.array(
      SCHEMA_OF_PLAYER_TO_PARTICIPANT_MAPPING,
    ),
    numberOfWinningParticipant: z.number().int().positive().nullable(),
    numberOfWinningPlayer: z.number().int().positive().nullable(),
    ranking: z.array(SCHEMA_OF_PLAYER_RANK),
    rankingOfParticipants: z.array(SCHEMA_OF_PARTICIPANT_RANK),
    serializedMoves: z.array(z.string()),
    terminationReason: z.enum([
      "gameEnded",
      "maxTurnLimitReached",
      "forceCancelled",
      "executionFailure",
      "simulationStopped",
      "simulationCancelled",
      "simulationFailed",
    ]),
    timingsOfParticipants: z.array(SCHEMA_OF_TIMING_OF_PARTICIPANT),
    turnsOfPlayers: z.array(
      z
        .object({
          countOfTurns: z.number().int().nonnegative(),
          numberOfPlayer: z.number().int().positive(),
        })
        .strict(),
    ),
  })
  .strict();

type ResultOfTrial = z.infer<typeof SCHEMA_OF_RESULT_OF_TRIAL>;
type ResultOfTrialForDisplay = ResultOfTrial & { jsonOfStoredResult: string };

const parseJsonValue = (json: string): unknown => {
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
};

const parseConfigurationOfSimulation = (
  configurationJson: string,
): ConfigurationOfSimulationForDisplay | null => {
  const result = SCHEMA_OF_SIMULATION_CONFIGURATION_FOR_DISPLAY.safeParse(
    parseJsonValue(configurationJson),
  );
  return result.success ? result.data : null;
};

const parseResultOfTrial = (resultJson: string | null) => {
  if (resultJson === null) {
    return null;
  }
  const result = SCHEMA_OF_RESULT_OF_TRIAL.safeParse(parseJsonValue(resultJson));
  return result.success ? { ...result.data, jsonOfStoredResult: resultJson } : null;
};

export {
  SCHEMA_OF_RESULT_OF_TRIAL,
  SCHEMA_OF_SIMULATION_CONFIGURATION_FOR_DISPLAY,
  parseConfigurationOfSimulation,
  parseResultOfTrial,
};
export type { ConfigurationOfSimulationForDisplay, ResultOfTrial, ResultOfTrialForDisplay };
