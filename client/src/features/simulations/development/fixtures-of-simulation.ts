import type {
  LudiiAgentsForGame,
  LudiiRegisteredAgent_Serialize,
  ResponseOfSimulationDetails_Serialize,
  ResponseOfSimulationQueueStatus_Serialize,
  ResponseOfSimulationSummary_Serialize,
  ResponseOfTrialPage_Serialize,
  SimulationInQueue_Serialize,
  SimulationInVariantList_Serialize,
} from "@/shared/api/generated/simulations/commands";

import { IDS_OF_DEVELOPMENT_FIXTURES } from "@/shared/development/ids-of-development-fixtures";

const DATE_OF_FIXTURE = "2026-01-15T12:00:00.000Z";
const VERSION_OF_LUDII = "1.3.14";
const VERSION_OF_JAVA = "25";
const TRIAL_SLOT_CAPACITY = 2;
const COUNT_OF_TRIALS_OF_RUNNING_SIMULATION = 5;
const COUNT_OF_TRIALS_OF_COMPLETED_SIMULATION = 1;

const createConfigurationJsonOfSimulation = (countOfTrialsRequested: number): string =>
  JSON.stringify({
    assignments: [
      {
        configuration: {
          leniency: null,
          maxIterationsPerMove: 1000,
          maxSearchDepthPerMove: null,
          maxSecondsPerMove: 2,
        },
        numberOfPlayer: 1,
        registeredAgentName: "Random",
      },
      {
        configuration: {
          leniency: null,
          maxIterationsPerMove: 1000,
          maxSearchDepthPerMove: null,
          maxSecondsPerMove: 2,
        },
        numberOfPlayer: 2,
        registeredAgentName: "UCT",
      },
    ],
    countOfTrialsRequested,
    maxTurnsPerPlayer: 200,
    variant: {
      selections: [{ nameOfItem: "Capture all the dogs", nameOfOption: "End Rules" }],
    },
    versionOfJava: VERSION_OF_JAVA,
    versionOfLudii: VERSION_OF_LUDII,
  });

const SIMULATION_SNAPSHOT = {
  configurationJson: createConfigurationJsonOfSimulation(COUNT_OF_TRIALS_OF_RUNNING_SIMULATION),
  countOfTrialsRequested: COUNT_OF_TRIALS_OF_RUNNING_SIMULATION,
  createdAt: DATE_OF_FIXTURE,
  fingerprintOfConfiguration: "development:simulation-running",
  finishedAt: null,
  id: IDS_OF_DEVELOPMENT_FIXTURES.simulation,
  idOfVariant: IDS_OF_DEVELOPMENT_FIXTURES.variant,
  messageOfFailure: null,
  name: "Adugo — Random vs UCT",
  notes: "A running simulation fixture.",
  startedAt: DATE_OF_FIXTURE,
  status: "running",
  updatedAt: DATE_OF_FIXTURE,
} satisfies SimulationInVariantList_Serialize;

const SIMULATION = {
  ...SIMULATION_SNAPSHOT,
  idOfProject: IDS_OF_DEVELOPMENT_FIXTURES.project,
  idOfPrototype: IDS_OF_DEVELOPMENT_FIXTURES.prototype,
} satisfies ResponseOfSimulationDetails_Serialize;

const COMPLETED_SIMULATION_OVERRIDES = {
  configurationJson: createConfigurationJsonOfSimulation(COUNT_OF_TRIALS_OF_COMPLETED_SIMULATION),
  countOfTrialsRequested: COUNT_OF_TRIALS_OF_COMPLETED_SIMULATION,
  fingerprintOfConfiguration: "development:simulation-completed",
  finishedAt: DATE_OF_FIXTURE,
  id: IDS_OF_DEVELOPMENT_FIXTURES.simulationCompleted,
  name: "Adugo — completed baseline",
  notes: "A completed simulation fixture.",
  status: "completed",
} as const;

const COMPLETED_SIMULATION = {
  ...SIMULATION,
  ...COMPLETED_SIMULATION_OVERRIDES,
} satisfies ResponseOfSimulationDetails_Serialize;

const COMPLETED_SIMULATION_IN_VARIANT_LIST = {
  ...SIMULATION_SNAPSHOT,
  ...COMPLETED_SIMULATION_OVERRIDES,
} satisfies SimulationInVariantList_Serialize;

const QUEUED_SIMULATION_OVERRIDES = {
  fingerprintOfConfiguration: "development:simulation-queued",
  id: IDS_OF_DEVELOPMENT_FIXTURES.simulationQueued,
  name: "Adugo — queued baseline",
  notes: "A queued simulation fixture.",
  startedAt: null,
  status: "queued",
} as const;

const QUEUED_SIMULATION = {
  ...SIMULATION,
  ...QUEUED_SIMULATION_OVERRIDES,
} satisfies ResponseOfSimulationDetails_Serialize;

const QUEUED_SIMULATION_IN_VARIANT_LIST = {
  ...SIMULATION_SNAPSHOT,
  ...QUEUED_SIMULATION_OVERRIDES,
} satisfies SimulationInVariantList_Serialize;

const SIMULATIONS = [SIMULATION_SNAPSHOT] satisfies SimulationInVariantList_Serialize[];
const SIMULATIONS_WITH_COMPLETED = [
  COMPLETED_SIMULATION_IN_VARIANT_LIST,
] satisfies SimulationInVariantList_Serialize[];
const SIMULATIONS_WITH_QUEUED = [
  QUEUED_SIMULATION_IN_VARIANT_LIST,
] satisfies SimulationInVariantList_Serialize[];
const EMPTY_SIMULATIONS: SimulationInVariantList_Serialize[] = [];

const QUEUED_SIMULATIONS = [
  { queuePosition: 1, simulation: QUEUED_SIMULATION },
] satisfies SimulationInQueue_Serialize[];
const EMPTY_QUEUED_SIMULATIONS: SimulationInQueue_Serialize[] = [];

const SIMULATION_QUEUE_STATUS_WITH_ACTIVE_AND_WAITING = {
  countOfLeasedTrialSlots: 1,
  countOfQueuedSimulations: QUEUED_SIMULATIONS.length,
  idOfActiveSimulation: SIMULATION.id,
  trialSlotCapacity: TRIAL_SLOT_CAPACITY,
} satisfies ResponseOfSimulationQueueStatus_Serialize;

const SIMULATION_QUEUE_STATUS_ACTIVE = {
  countOfLeasedTrialSlots: 1,
  countOfQueuedSimulations: 0,
  idOfActiveSimulation: SIMULATION.id,
  trialSlotCapacity: TRIAL_SLOT_CAPACITY,
} satisfies ResponseOfSimulationQueueStatus_Serialize;

const SIMULATION_QUEUE_STATUS_EMPTY = {
  countOfLeasedTrialSlots: 0,
  countOfQueuedSimulations: 0,
  idOfActiveSimulation: null,
  trialSlotCapacity: TRIAL_SLOT_CAPACITY,
} satisfies ResponseOfSimulationQueueStatus_Serialize;

const SIMULATION_QUEUE_STATUS_WITH_WAITING_SIMULATIONS = {
  countOfLeasedTrialSlots: 0,
  countOfQueuedSimulations: QUEUED_SIMULATIONS.length,
  idOfActiveSimulation: null,
  trialSlotCapacity: TRIAL_SLOT_CAPACITY,
} satisfies ResponseOfSimulationQueueStatus_Serialize;

const SUMMARY_OF_SIMULATION = {
  averageCountOfMoves: 24.5,
  averageDurationInMilliseconds: 1250,
  countOfCancelledTrials: 0,
  countOfCompletedTrials: 1,
  countOfFailedTrials: 0,
  countOfPendingTrials: 3,
  countOfRunningTrials: 1,
  countOfSkippedTrials: 0,
  countOfTrialsRequested: SIMULATION.countOfTrialsRequested,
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

const SUMMARY_OF_QUEUED_SIMULATION = {
  averageCountOfMoves: null,
  averageDurationInMilliseconds: null,
  countOfCancelledTrials: 0,
  countOfCompletedTrials: 0,
  countOfFailedTrials: 0,
  countOfPendingTrials: QUEUED_SIMULATION.countOfTrialsRequested,
  countOfRunningTrials: 0,
  countOfSkippedTrials: 0,
  countOfTrialsRequested: QUEUED_SIMULATION.countOfTrialsRequested,
  countOfTrialsWithoutUniqueWinner: 0,
  countOfTruncatedTrials: 0,
  players: [],
} satisfies ResponseOfSimulationSummary_Serialize;

const SUMMARY_OF_COMPLETED_SIMULATION = {
  averageCountOfMoves: 18,
  averageDurationInMilliseconds: 950,
  countOfCancelledTrials: 0,
  countOfCompletedTrials: 1,
  countOfFailedTrials: 0,
  countOfPendingTrials: 0,
  countOfRunningTrials: 0,
  countOfSkippedTrials: 0,
  countOfTrialsRequested: COMPLETED_SIMULATION.countOfTrialsRequested,
  countOfTrialsWithoutUniqueWinner: 0,
  countOfTruncatedTrials: 0,
  players: [
    {
      averageRank: 1,
      countOfCompletedTrials: 1,
      countOfFirstPlaces: 1,
      countOfWins: 1,
      numberOfPlayer: 1,
    },
    {
      averageRank: 2,
      countOfCompletedTrials: 1,
      countOfFirstPlaces: 0,
      countOfWins: 0,
      numberOfPlayer: 2,
    },
  ],
} satisfies ResponseOfSimulationSummary_Serialize;

const TRIALS = {
  items: [
    {
      countOfMoves: "23",
      createdAt: DATE_OF_FIXTURE,
      durationInMilliseconds: "1250",
      finishedAt: DATE_OF_FIXTURE,
      id: IDS_OF_DEVELOPMENT_FIXTURES.trialCompleted,
      idOfSimulation: SIMULATION.id,
      messageOfFailure: null,
      number: 1,
      numberOfWinningPlayer: 2,
      startedAt: DATE_OF_FIXTURE,
      status: "completed",
      terminationReason: "The game ended normally.",
    },
    {
      countOfMoves: null,
      createdAt: DATE_OF_FIXTURE,
      durationInMilliseconds: null,
      finishedAt: null,
      id: IDS_OF_DEVELOPMENT_FIXTURES.trialRunning,
      idOfSimulation: SIMULATION.id,
      messageOfFailure: null,
      number: 2,
      numberOfWinningPlayer: null,
      startedAt: DATE_OF_FIXTURE,
      status: "running",
      terminationReason: null,
    },
    {
      countOfMoves: null,
      createdAt: DATE_OF_FIXTURE,
      durationInMilliseconds: null,
      finishedAt: null,
      id: IDS_OF_DEVELOPMENT_FIXTURES.trialPending,
      idOfSimulation: SIMULATION.id,
      messageOfFailure: null,
      number: 3,
      numberOfWinningPlayer: null,
      startedAt: null,
      status: "pending",
      terminationReason: null,
    },
    {
      countOfMoves: null,
      createdAt: DATE_OF_FIXTURE,
      durationInMilliseconds: null,
      finishedAt: null,
      id: IDS_OF_DEVELOPMENT_FIXTURES.trialPendingFourth,
      idOfSimulation: SIMULATION.id,
      messageOfFailure: null,
      number: 4,
      numberOfWinningPlayer: null,
      startedAt: null,
      status: "pending",
      terminationReason: null,
    },
    {
      countOfMoves: null,
      createdAt: DATE_OF_FIXTURE,
      durationInMilliseconds: null,
      finishedAt: null,
      id: IDS_OF_DEVELOPMENT_FIXTURES.trialPendingFifth,
      idOfSimulation: SIMULATION.id,
      messageOfFailure: null,
      number: 5,
      numberOfWinningPlayer: null,
      startedAt: null,
      status: "pending",
      terminationReason: null,
    },
  ],
  nextOffset: null,
} satisfies ResponseOfTrialPage_Serialize;

const TRIALS_OF_QUEUED_SIMULATION = {
  items: [
    {
      countOfMoves: null,
      createdAt: DATE_OF_FIXTURE,
      durationInMilliseconds: null,
      finishedAt: null,
      id: IDS_OF_DEVELOPMENT_FIXTURES.trialQueuedFirst,
      idOfSimulation: QUEUED_SIMULATION.id,
      messageOfFailure: null,
      number: 1,
      numberOfWinningPlayer: null,
      startedAt: null,
      status: "pending",
      terminationReason: null,
    },
    {
      countOfMoves: null,
      createdAt: DATE_OF_FIXTURE,
      durationInMilliseconds: null,
      finishedAt: null,
      id: IDS_OF_DEVELOPMENT_FIXTURES.trialQueuedSecond,
      idOfSimulation: QUEUED_SIMULATION.id,
      messageOfFailure: null,
      number: 2,
      numberOfWinningPlayer: null,
      startedAt: null,
      status: "pending",
      terminationReason: null,
    },
    {
      countOfMoves: null,
      createdAt: DATE_OF_FIXTURE,
      durationInMilliseconds: null,
      finishedAt: null,
      id: IDS_OF_DEVELOPMENT_FIXTURES.trialQueuedThird,
      idOfSimulation: QUEUED_SIMULATION.id,
      messageOfFailure: null,
      number: 3,
      numberOfWinningPlayer: null,
      startedAt: null,
      status: "pending",
      terminationReason: null,
    },
    {
      countOfMoves: null,
      createdAt: DATE_OF_FIXTURE,
      durationInMilliseconds: null,
      finishedAt: null,
      id: IDS_OF_DEVELOPMENT_FIXTURES.trialQueuedFourth,
      idOfSimulation: QUEUED_SIMULATION.id,
      messageOfFailure: null,
      number: 4,
      numberOfWinningPlayer: null,
      startedAt: null,
      status: "pending",
      terminationReason: null,
    },
    {
      countOfMoves: null,
      createdAt: DATE_OF_FIXTURE,
      durationInMilliseconds: null,
      finishedAt: null,
      id: IDS_OF_DEVELOPMENT_FIXTURES.trialQueuedFifth,
      idOfSimulation: QUEUED_SIMULATION.id,
      messageOfFailure: null,
      number: 5,
      numberOfWinningPlayer: null,
      startedAt: null,
      status: "pending",
      terminationReason: null,
    },
  ],
  nextOffset: null,
} satisfies ResponseOfTrialPage_Serialize;

const COMPLETED_TRIALS = {
  items: [
    {
      countOfMoves: "19",
      createdAt: DATE_OF_FIXTURE,
      durationInMilliseconds: "950",
      finishedAt: DATE_OF_FIXTURE,
      id: IDS_OF_DEVELOPMENT_FIXTURES.trialCompletedForCompletedSimulation,
      idOfSimulation: COMPLETED_SIMULATION.id,
      messageOfFailure: null,
      number: 1,
      numberOfWinningPlayer: 1,
      startedAt: DATE_OF_FIXTURE,
      status: "completed",
      terminationReason: "The game ended normally.",
    },
  ],
  nextOffset: null,
} satisfies ResponseOfTrialPage_Serialize;

const REGISTERED_AGENTS = [
  {
    className: "other.AI.RandomAI",
    defaultLeniency: null,
    defaultMaxIterationsPerMove: null,
    defaultMaxSearchDepthPerMove: null,
    defaultMaxSecondsPerMove: null,
    error: null,
    friendlyName: "Random",
    registeredName: "Random",
    seedability: "NOT_GUARANTEED",
    seedabilityDetails:
      "Ludii RandomAI uses ThreadLocalRandom, which is not controlled by the trial game seed.",
  },
  {
    className: "other.AI.UCT",
    defaultLeniency: null,
    defaultMaxIterationsPerMove: 1000,
    defaultMaxSearchDepthPerMove: null,
    defaultMaxSecondsPerMove: 2,
    error: null,
    friendlyName: "UCT",
    registeredName: "UCT",
    seedability: "NOT_GUARANTEED",
    seedabilityDetails:
      "The built-in search strategy uses random sources outside Volvelle's seeded game Context.",
  },
] satisfies LudiiRegisteredAgent_Serialize[];

const EMPTY_REGISTERED_AGENTS: LudiiRegisteredAgent_Serialize[] = [];

const SIMULATION_CREATION_REQUIREMENTS = {
  countOfPlayers: 2,
  registeredAgentNames: REGISTERED_AGENTS.map((agent) => agent.registeredName),
} satisfies Pick<LudiiAgentsForGame, "countOfPlayers" | "registeredAgentNames">;

const SIMULATION_CREATION_REQUIREMENTS_WITHOUT_AGENTS = {
  ...SIMULATION_CREATION_REQUIREMENTS,
  registeredAgentNames: [],
} satisfies Pick<LudiiAgentsForGame, "countOfPlayers" | "registeredAgentNames">;

export {
  COMPLETED_SIMULATION,
  COMPLETED_TRIALS,
  EMPTY_QUEUED_SIMULATIONS,
  EMPTY_REGISTERED_AGENTS,
  EMPTY_SIMULATIONS,
  QUEUED_SIMULATIONS,
  QUEUED_SIMULATION,
  REGISTERED_AGENTS,
  SIMULATION,
  SIMULATION_CREATION_REQUIREMENTS,
  SIMULATION_CREATION_REQUIREMENTS_WITHOUT_AGENTS,
  SIMULATION_QUEUE_STATUS_WITH_ACTIVE_AND_WAITING,
  SIMULATION_QUEUE_STATUS_ACTIVE,
  SIMULATION_QUEUE_STATUS_EMPTY,
  SIMULATION_QUEUE_STATUS_WITH_WAITING_SIMULATIONS,
  SIMULATIONS,
  SIMULATIONS_WITH_COMPLETED,
  SIMULATIONS_WITH_QUEUED,
  SUMMARY_OF_COMPLETED_SIMULATION,
  SUMMARY_OF_QUEUED_SIMULATION,
  SUMMARY_OF_SIMULATION,
  TRIALS,
  TRIALS_OF_QUEUED_SIMULATION,
};
