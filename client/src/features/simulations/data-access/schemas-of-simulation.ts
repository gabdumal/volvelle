import { z } from "zod";

import type {
  DtoOfLudiiAgentsForGame,
  DtoOfLudiiRegisteredAgent,
  DtoOfQueuedSimulation,
  DtoOfSimulation,
  DtoOfSimulationQueueStatus,
  DtoOfStatisticsOfPlayerInSimulation,
  DtoOfSummaryOfSimulation,
  DtoOfTrial,
} from "@/shared/api/generated/simulations/commands";

const MINIMUM_LENGTH_OF_NON_EMPTY_STRING = 1;

const SCHEMA_OF_LUDII_REGISTERED_AGENT = z.object({
  className: z.string().nullable(),
  defaultLeniency: z.number().nullable(),
  defaultMaxIterationsPerMove: z.number().int().nullable(),
  defaultMaxSearchDepthPerMove: z.number().int().nullable(),
  defaultMaxSecondsPerMove: z.number().nullable(),
  error: z.string().nullable(),
  friendlyName: z.string().nullable(),
  registeredName: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
  seedability: z.enum(["GUARANTEED", "NOT_GUARANTEED", "UNVERIFIED"]),
  seedabilityDetails: z.string(),
}) satisfies z.ZodType<DtoOfLudiiRegisteredAgent>;

const SCHEMA_OF_LUDII_AGENTS_FOR_GAME = z.object({
  countOfPlayers: z.number().int().positive(),
  gameRandomnessSeedability: z.enum(["GUARANTEED", "NOT_GUARANTEED", "UNVERIFIED"]),
  gameRandomnessSeedabilityDetails: z.string(),
  isAlternating: z.boolean(),
  isSimultaneous: z.boolean(),
  isStochastic: z.boolean(),
  javaVersion: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
  nameOfGame: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
  notes: z.array(z.string()),
  registeredAgentNames: z.array(z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING)),
  version: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
}) satisfies z.ZodType<DtoOfLudiiAgentsForGame>;

const SCHEMA_OF_SIMULATION = z.object({
  configurationJson: z.string(),
  countOfTrialsRequested: z.number().int().positive(),
  createdAt: z.string(),
  fingerprintOfConfiguration: z.string(),
  finishedAt: z.string().nullable(),
  id: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
  idOfVariant: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
  messageOfFailure: z.string().nullable(),
  name: z.string(),
  notes: z.string(),
  startedAt: z.string().nullable(),
  status: z.enum([
    "queued",
    "running",
    "pausing",
    "paused",
    "stopping",
    "cancelling",
    "completed",
    "stopped",
    "cancelled",
    "failed",
  ]),
  updatedAt: z.string(),
}) satisfies z.ZodType<DtoOfSimulation>;

const SCHEMA_OF_DELETE_SIMULATION_RESPONSE = z.null();

const SCHEMA_OF_SIMULATION_QUEUE_STATUS = z
  .object({
    countOfLeasedWorkers: z.number().int().nonnegative(),
    countOfQueuedSimulations: z.number().int().nonnegative(),
    idOfActiveSimulation: z.string().nullable(),
    workerPoolCapacity: z.number().int().positive(),
  })
  .refine(
    (status) => status.countOfLeasedWorkers <= status.workerPoolCapacity,
    "The number of leased workers cannot exceed the worker-pool capacity.",
  ) satisfies z.ZodType<DtoOfSimulationQueueStatus>;

const SCHEMA_OF_QUEUED_SIMULATION = z.object({
  queuePosition: z.number().int().positive(),
  simulation: SCHEMA_OF_SIMULATION,
}) satisfies z.ZodType<DtoOfQueuedSimulation>;

const SCHEMA_OF_TRIAL = z.object({
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
  id: z.string(),
  idOfSimulation: z.string(),
  messageOfFailure: z.string().nullable(),
  number: z.number().int().positive(),
  resultJson: z.string().nullable(),
  startedAt: z.string().nullable(),
  status: z.enum([
    "pending",
    "running",
    "completed",
    "truncated",
    "cancelled",
    "failed",
    "skipped",
  ]),
  terminationReason: z.string().nullable(),
}) satisfies z.ZodType<DtoOfTrial>;

const SCHEMA_OF_STATISTICS_OF_PLAYER = z.object({
  averageRank: z.number().nullable(),
  countOfCompletedTrials: z.number().int().nonnegative(),
  countOfFirstPlaces: z.number().int().nonnegative(),
  countOfWins: z.number().int().nonnegative(),
  numberOfPlayer: z.number().int().positive(),
}) satisfies z.ZodType<DtoOfStatisticsOfPlayerInSimulation>;

const SCHEMA_OF_SIMULATION_SUMMARY = z.object({
  averageCountOfMoves: z.number().nullable(),
  averageDurationInMilliseconds: z.number().nullable(),
  countOfCancelledTrials: z.number().int().nonnegative(),
  countOfCompletedTrials: z.number().int().nonnegative(),
  countOfFailedTrials: z.number().int().nonnegative(),
  countOfPendingTrials: z.number().int().nonnegative(),
  countOfRunningTrials: z.number().int().nonnegative(),
  countOfSkippedTrials: z.number().int().nonnegative(),
  countOfTrialsRequested: z.number().int().nonnegative(),
  countOfTrialsWithoutUniqueWinner: z.number().int().nonnegative(),
  countOfTruncatedTrials: z.number().int().nonnegative(),
  players: z.array(SCHEMA_OF_STATISTICS_OF_PLAYER),
}) satisfies z.ZodType<DtoOfSummaryOfSimulation>;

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
          numberOfPlayer: z.number().int().positive(),
          registeredAgentName: z.string(),
        })
        .loose(),
    ),
    countOfTrialsRequested: z.number().int().positive(),
    maxTurnsPerPlayer: z.number().int().positive().nullable(),
    variant: z
      .object({
        metadataOfGame: z
          .object({
            name: z.string().nullable(),
          })
          .loose()
          .optional(),
        optionsInEffect: z.array(z.string()).optional(),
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

const SCHEMA_OF_RESULT_OF_TRIAL = z
  .object({
    countOfPlayoutMoves: z.number().int().nonnegative(),
    countOfSetupMoves: z.number().int().nonnegative(),
    durationInMilliseconds: z.number().int().nonnegative(),
    endType: z.string().nullable(),
    numberOfWinningPlayer: z.number().int().positive().nullable(),
    ranking: z.array(
      z.object({
        numberOfPlayer: z.number().int().positive(),
        rank: z.number(),
      }),
    ),
    terminationReason: z.string(),
  })
  .loose();

const parseJsonValue = (json: string): unknown => {
  try {
    const value: unknown = JSON.parse(json);
    return value;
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

export type { ConfigurationOfSimulationForDisplay };

export {
  SCHEMA_OF_DELETE_SIMULATION_RESPONSE,
  SCHEMA_OF_LUDII_AGENTS_FOR_GAME,
  SCHEMA_OF_LUDII_REGISTERED_AGENT,
  SCHEMA_OF_QUEUED_SIMULATION,
  SCHEMA_OF_SIMULATION,
  SCHEMA_OF_SIMULATION_CONFIGURATION_FOR_DISPLAY,
  SCHEMA_OF_SIMULATION_QUEUE_STATUS,
  SCHEMA_OF_SIMULATION_SUMMARY,
  SCHEMA_OF_TRIAL,
  parseConfigurationOfSimulation,
  parseResultOfTrial,
};
