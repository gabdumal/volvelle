import { z } from "zod";

import type {
  LudiiAgentsForGame,
  LudiiRegisteredAgent_Serialize,
  PlayerStatisticsInSimulationSummary_Serialize,
  ResponseOfSimulationCreation_Serialize,
  ResponseOfSimulationDetails_Serialize,
  ResponseOfSimulationLifecycle_Serialize,
  ResponseOfSimulationQueueStatus_Serialize,
  ResponseOfSimulationSummary_Serialize,
  ResponseOfSimulationUpdate_Serialize,
  ResponseOfTrialPage_Serialize,
  SimulationInQueue_Serialize,
  SimulationInVariantList_Serialize,
  TrialInSimulationList_Serialize,
} from "@/shared/api/generated/simulations/commands";

import { STATUS_OF_SIMULATION } from "@/features/simulations/model/status-of-simulation";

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
}) satisfies z.ZodType<LudiiRegisteredAgent_Serialize>;

const SCHEMA_OF_SIMULATION_CREATION_REQUIREMENTS = z.object({
  countOfPlayers: z.number().int().positive(),
  registeredAgentNames: z.array(z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING)),
}) satisfies z.ZodType<Pick<LudiiAgentsForGame, "countOfPlayers" | "registeredAgentNames">>;

const createSchemaOfSimulationRecord = () =>
  z.object({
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
    status: z.enum(STATUS_OF_SIMULATION),
    updatedAt: z.string(),
  });

// Each operation has its own schema and generated response type, even where the wire fields match.
const SCHEMA_OF_SIMULATION_CREATION =
  createSchemaOfSimulationRecord() satisfies z.ZodType<ResponseOfSimulationCreation_Serialize>;
const SCHEMA_OF_SIMULATION_DETAILS = createSchemaOfSimulationRecord().extend({
  idOfProject: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
  idOfPrototype: z.string().min(MINIMUM_LENGTH_OF_NON_EMPTY_STRING),
}) satisfies z.ZodType<ResponseOfSimulationDetails_Serialize>;
const SCHEMA_OF_SIMULATION_UPDATE =
  createSchemaOfSimulationRecord() satisfies z.ZodType<ResponseOfSimulationUpdate_Serialize>;
const SCHEMA_OF_SIMULATION_LIFECYCLE =
  createSchemaOfSimulationRecord() satisfies z.ZodType<ResponseOfSimulationLifecycle_Serialize>;
const SCHEMA_OF_SIMULATION_IN_VARIANT_LIST =
  createSchemaOfSimulationRecord() satisfies z.ZodType<SimulationInVariantList_Serialize>;

const SCHEMA_OF_DELETE_SIMULATION_RESPONSE = z.null();

const SCHEMA_OF_SIMULATION_QUEUE_STATUS = z
  .object({
    countOfLeasedTrialSlots: z.number().int().nonnegative(),
    countOfQueuedSimulations: z.number().int().nonnegative(),
    idOfActiveSimulation: z.string().nullable(),
    trialSlotCapacity: z.number().int().nonnegative(),
  })
  .refine(
    (status) => status.countOfLeasedTrialSlots <= status.trialSlotCapacity,
    "The number of leased trial slots cannot exceed the trial-slot capacity.",
  ) satisfies z.ZodType<ResponseOfSimulationQueueStatus_Serialize>;

const SCHEMA_OF_SIMULATION_IN_QUEUE = z.object({
  queuePosition: z.number().int().positive(),
  simulation: SCHEMA_OF_SIMULATION_DETAILS,
}) satisfies z.ZodType<SimulationInQueue_Serialize>;

const SCHEMA_OF_NONNEGATIVE_INTEGER_AS_STRING = z.string().regex(/^(?<value>0|[1-9]\d*)$/u);

const SCHEMA_OF_TRIAL_IN_SIMULATION_LIST = z.object({
  countOfMoves: SCHEMA_OF_NONNEGATIVE_INTEGER_AS_STRING.nullable(),
  createdAt: z.string(),
  durationInMilliseconds: SCHEMA_OF_NONNEGATIVE_INTEGER_AS_STRING.nullable(),
  finishedAt: z.string().nullable(),
  id: z.string(),
  idOfSimulation: z.string(),
  messageOfFailure: z.string().nullable(),
  number: z.number().int().positive(),
  numberOfWinningPlayer: z.number().int().positive().nullable(),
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
}) satisfies z.ZodType<TrialInSimulationList_Serialize>;

const SCHEMA_OF_TRIAL_PAGE = z.object({
  items: z.array(SCHEMA_OF_TRIAL_IN_SIMULATION_LIST),
  nextOffset: z.number().int().nonnegative().nullable(),
}) satisfies z.ZodType<ResponseOfTrialPage_Serialize>;

const SCHEMA_OF_PLAYER_STATISTICS_IN_SIMULATION_SUMMARY = z.object({
  averageRank: z.number().nullable(),
  countOfCompletedTrials: z.number().int().nonnegative(),
  countOfFirstPlaces: z.number().int().nonnegative(),
  countOfWins: z.number().int().nonnegative(),
  numberOfPlayer: z.number().int().positive(),
}) satisfies z.ZodType<PlayerStatisticsInSimulationSummary_Serialize>;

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
  players: z.array(SCHEMA_OF_PLAYER_STATISTICS_IN_SIMULATION_SUMMARY),
}) satisfies z.ZodType<ResponseOfSimulationSummary_Serialize>;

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

export {
  SCHEMA_OF_DELETE_SIMULATION_RESPONSE,
  SCHEMA_OF_LUDII_REGISTERED_AGENT,
  SCHEMA_OF_PLAYER_STATISTICS_IN_SIMULATION_SUMMARY,
  SCHEMA_OF_RESULT_OF_TRIAL,
  SCHEMA_OF_SIMULATION_CONFIGURATION_FOR_DISPLAY,
  SCHEMA_OF_SIMULATION_CREATION,
  SCHEMA_OF_SIMULATION_CREATION_REQUIREMENTS,
  SCHEMA_OF_SIMULATION_DETAILS,
  SCHEMA_OF_SIMULATION_IN_QUEUE,
  SCHEMA_OF_SIMULATION_IN_VARIANT_LIST,
  SCHEMA_OF_SIMULATION_LIFECYCLE,
  SCHEMA_OF_SIMULATION_QUEUE_STATUS,
  SCHEMA_OF_SIMULATION_SUMMARY,
  SCHEMA_OF_SIMULATION_UPDATE,
  SCHEMA_OF_TRIAL_IN_SIMULATION_LIST,
  SCHEMA_OF_TRIAL_PAGE,
  parseConfigurationOfSimulation,
  parseResultOfTrial,
};
export type { ConfigurationOfSimulationForDisplay };
