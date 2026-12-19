import { z } from "zod";

const SCHEMA_OF_SIMULATION_CONFIGURATION_FOR_DISPLAY = z
  .object({
    assignments: z.array(
      z
        .object({
          configuration: z
            .object({
              leniency: z.number().nullable(),
              maxIterationsPerMove: z.number().int().nullable(),
              maxSearchDepthPerMove: z.number().int().nullable(),
              maxSecondsPerMove: z.number().nullable(),
            })
            .loose(),
          defaultsOfAgent: z.object({
            leniency: z.number().nullable(),
            maxIterationsPerMove: z.number().int().nullable(),
            maxSearchDepthPerMove: z.number().int().nullable(),
            maxSecondsPerMove: z.number().nullable(),
          }),
          numberOfPlayer: z.number().int().positive(),
          registeredAgentName: z.string(),
        })
        .loose(),
    ),
    countOfTrialsRequested: z.number().int().positive(),
    maxTurnsPerPlayer: z.number().int().positive().nullable(),
    variant: z
      .object({
        selections: z.array(
          z.object({
            nameOfItem: z.string(),
            nameOfOption: z.string(),
          }),
        ),
      })
      .loose()
      .optional(),
    versionOfJava: z.string(),
    versionOfLudii: z.string(),
  })
  .loose();

type ConfigurationOfSimulationForDisplay = z.infer<
  typeof SCHEMA_OF_SIMULATION_CONFIGURATION_FOR_DISPLAY
>;

const SCHEMA_OF_PLAYER_TO_AGENT_MAPPING = z
  .object({
    numberOfPlayer: z.number().int().positive(),
    slotOfAgent: z.number().int().nonnegative(),
  })
  .strict();

const SCHEMA_OF_RESULT_OF_TRIAL = z
  .object({
    countOfPlayoutMoves: z.number().int().nonnegative(),
    countOfSetupMoves: z.number().int().nonnegative(),
    durationInMilliseconds: z.number().int().nonnegative(),
    endType: z.string().nullable(),
    mappingsOfPlayersToAgentsAtCompletion: z.array(SCHEMA_OF_PLAYER_TO_AGENT_MAPPING),
    mappingsOfPlayersToAgentsAtInitialization: z.array(SCHEMA_OF_PLAYER_TO_AGENT_MAPPING),
    numberOfWinningPlayer: z.number().int().positive().nullable(),
    ranking: z.array(
      z
        .object({
          numberOfPlayer: z.number().int().positive(),
          rank: z.number(),
        })
        .strict(),
    ),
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
    timingsOfAgents: z.array(
      z
        .object({
          countOfDecisions: z.number().int().nonnegative(),
          slotOfAgent: z.number().int().nonnegative(),
          totalThinkingTimeInMilliseconds: z.number().int().nonnegative(),
        })
        .strict(),
    ),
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
  return result.success ? result.data : null;
};

export {
  SCHEMA_OF_RESULT_OF_TRIAL,
  SCHEMA_OF_SIMULATION_CONFIGURATION_FOR_DISPLAY,
  parseConfigurationOfSimulation,
  parseResultOfTrial,
};
export type { ConfigurationOfSimulationForDisplay, ResultOfTrial };
