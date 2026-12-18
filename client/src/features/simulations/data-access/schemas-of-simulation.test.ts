import { describe, expect, it } from "vite-plus/test";

import {
  SCHEMA_OF_RESULT_OF_TRIAL,
  SCHEMA_OF_SIMULATION_CONFIGURATION_FOR_DISPLAY,
  SCHEMA_OF_SIMULATION_CREATION,
  SCHEMA_OF_SIMULATION_CREATION_REQUIREMENTS,
  SCHEMA_OF_SIMULATION_DETAILS,
  SCHEMA_OF_SIMULATION_IN_QUEUE,
  SCHEMA_OF_SIMULATION_IN_VARIANT_LIST,
  SCHEMA_OF_SIMULATION_LIFECYCLE,
  SCHEMA_OF_SIMULATION_QUEUE_STATUS,
  SCHEMA_OF_SIMULATION_UPDATE,
  SCHEMA_OF_TRIAL_PAGE,
  parseConfigurationOfSimulation,
  parseResultOfTrial,
} from "@/features/simulations/data-access/schemas-of-simulation";

describe("Simulation creation requirements response schema", () => {
  it("accepts the minimal player-count and compatible-agent projection", () => {
    const response = {
      countOfPlayers: 2,
      registeredAgentNames: ["Random", "UCT"],
    } as const;

    expect(SCHEMA_OF_SIMULATION_CREATION_REQUIREMENTS.safeParse(response).success).toBe(true);
    expect(
      SCHEMA_OF_SIMULATION_CREATION_REQUIREMENTS.safeParse({
        ...response,
        countOfPlayers: 0,
      }).success,
    ).toBe(false);
    expect(
      SCHEMA_OF_SIMULATION_CREATION_REQUIREMENTS.safeParse({
        ...response,
        registeredAgentNames: [""],
      }).success,
    ).toBe(false);
  });

  it("does not expose runtime metadata returned internally by Ludii", () => {
    const parsed = SCHEMA_OF_SIMULATION_CREATION_REQUIREMENTS.parse({
      countOfPlayers: 2,
      gameRandomnessSeedability: "GUARANTEED",
      javaVersion: "25",
      registeredAgentNames: ["Random", "UCT"],
      version: "1.3.14",
    });

    expect(parsed).toEqual({
      countOfPlayers: 2,
      registeredAgentNames: ["Random", "UCT"],
    });
  });
});

const COUNT_OF_ONE = 1;
const NUMBER_OF_FIRST_TRIAL = 1;
const NUMBER_OF_PLAYER_ONE = 1;

const isRecord = function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
};

const isNonEmptyArrayOfRecords = function isNonEmptyArrayOfRecords(
  value: unknown,
): value is [Record<string, unknown>, ...Record<string, unknown>[]] {
  return Array.isArray(value) && value.length >= COUNT_OF_ONE && value.every(isRecord);
};

describe("Simulation API response schemas", () => {
  const simulationSnapshot = {
    configurationJson: JSON.stringify({
      assignments: [
        {
          assessmentOfRandomness: { details: [], seedability: "NOT_GUARANTEED" },
          configuration: {
            leniency: null,
            maxIterationsPerMove: null,
            maxSearchDepthPerMove: null,
            maxSecondsPerMove: null,
          },
          defaultsOfAgent: {
            leniency: 0.25,
            maxIterationsPerMove: 7_500,
            maxSearchDepthPerMove: 42,
            maxSecondsPerMove: 3.5,
          },
          numberOfPlayer: NUMBER_OF_PLAYER_ONE,
          registeredAgentName: "Random",
        },
      ],
      countOfTrialsRequested: 10,
      maxTurnsPerPlayer: null,
      variant: {
        id: "variant-1",
        selections: [{ nameOfItem: "3 × 3", nameOfOption: "Board Size" }],
      },
      versionOfJava: "25",
      versionOfLudii: "1.3.14",
    }),
    countOfTrialsRequested: 10,
    createdAt: "2026-12-02T00:00:00Z",
    fingerprintOfConfiguration: "sha256:configuration",
    finishedAt: null,
    id: "simulation-1",
    idOfVariant: "variant-1",
    messageOfFailure: null,
    name: "Baseline matchup",
    notes: "",
    startedAt: null,
    status: "queued",
    updatedAt: "2026-12-02T00:00:00Z",
  } as const;
  const simulation = {
    ...simulationSnapshot,
    idOfProject: "project-1",
    idOfPrototype: "prototype-1",
  } as const;

  it("preserves full-range unsigned Trial metrics as decimal strings", () => {
    const trialPage = {
      items: [
        {
          countOfMoves: "18446744073709551615",
          createdAt: "2026-12-18T00:00:00Z",
          durationInMilliseconds: "18446744073709551615",
          finishedAt: null,
          id: "trial-1",
          idOfSimulation: "simulation-1",
          messageOfFailure: null,
          number: NUMBER_OF_FIRST_TRIAL,
          numberOfWinningPlayer: null,
          startedAt: null,
          status: "completed",
          terminationReason: "gameEnded",
        },
      ],
      nextOffset: null,
    };

    const parsed = SCHEMA_OF_TRIAL_PAGE.parse(trialPage);
    expect(parsed.items[0]?.durationInMilliseconds).toBe("18446744073709551615");
    expect(
      SCHEMA_OF_TRIAL_PAGE.safeParse({
        ...trialPage,
        items: [{ ...trialPage.items[0], durationInMilliseconds: Number.MAX_SAFE_INTEGER }],
      }).success,
    ).toBe(false);
  });

  it("validates queued simulation entries and positions", () => {
    expect(SCHEMA_OF_SIMULATION_IN_QUEUE.safeParse({ queuePosition: 1, simulation }).success).toBe(
      true,
    );
    expect(SCHEMA_OF_SIMULATION_IN_QUEUE.safeParse({ queuePosition: 0, simulation }).success).toBe(
      false,
    );
  });

  it("validates the simulation DTO and its display configuration", () => {
    expect(SCHEMA_OF_SIMULATION_DETAILS.safeParse(simulation).success).toBe(true);
    const configuration: unknown = JSON.parse(simulation.configurationJson);
    expect(SCHEMA_OF_SIMULATION_CONFIGURATION_FOR_DISPLAY.safeParse(configuration).success).toBe(
      true,
    );
    const parsedConfiguration = parseConfigurationOfSimulation(simulation.configurationJson);
    expect(parsedConfiguration?.assignments).toHaveLength(COUNT_OF_ONE);
    expect(parsedConfiguration?.assignments[0]?.defaultsOfAgent).toEqual({
      leniency: 0.25,
      maxIterationsPerMove: 7_500,
      maxSearchDepthPerMove: 42,
      maxSecondsPerMove: 3.5,
    });
    expect(parsedConfiguration?.variant?.selections).toEqual([
      { nameOfItem: "3 × 3", nameOfOption: "Board Size" },
    ]);
  });

  it("rejects assignment snapshots without captured agent defaults", () => {
    const configuration: unknown = JSON.parse(simulationSnapshot.configurationJson);
    if (!isRecord(configuration)) {
      throw new Error("The Simulation configuration snapshot must be an object.");
    }
    const { assignments } = configuration;
    if (!isNonEmptyArrayOfRecords(assignments)) {
      throw new Error("The Simulation configuration must contain assignment objects.");
    }
    const [firstAssignment] = assignments;
    delete firstAssignment.defaultsOfAgent;

    expect(SCHEMA_OF_SIMULATION_CONFIGURATION_FOR_DISPLAY.safeParse(configuration).success).toBe(
      false,
    );
  });

  it("validates separate operation response schemas with the same snapshot fields", () => {
    expect(SCHEMA_OF_SIMULATION_CREATION.safeParse(simulationSnapshot).success).toBe(true);
    expect(SCHEMA_OF_SIMULATION_UPDATE.safeParse(simulationSnapshot).success).toBe(true);
    expect(SCHEMA_OF_SIMULATION_LIFECYCLE.safeParse(simulationSnapshot).success).toBe(true);
    expect(SCHEMA_OF_SIMULATION_IN_VARIANT_LIST.safeParse(simulationSnapshot).success).toBe(true);
  });

  it("requires serialized nullable fields to be present", () => {
    const { finishedAt: _finishedAt, ...simulationWithoutFinishedAt } = simulation;
    expect(SCHEMA_OF_SIMULATION_DETAILS.safeParse(simulationWithoutFinishedAt).success).toBe(false);
  });

  it("requires owning project and prototype identifiers for simulation details", () => {
    const { idOfProject: _idOfProject, ...simulationWithoutProject } = simulation;
    const { idOfPrototype: _idOfPrototype, ...simulationWithoutPrototype } = simulation;

    expect(SCHEMA_OF_SIMULATION_DETAILS.safeParse(simulationWithoutProject).success).toBe(false);
    expect(SCHEMA_OF_SIMULATION_DETAILS.safeParse(simulationWithoutPrototype).success).toBe(false);
  });

  it("rejects simulation statuses that are not part of the backend lifecycle enum", () => {
    expect(
      SCHEMA_OF_SIMULATION_DETAILS.safeParse({ ...simulation, status: "futureState" }).success,
    ).toBe(false);
  });

  it("validates trial-slot utilization and rejects occupancy above slot capacity", () => {
    const status = {
      countOfLeasedTrialSlots: 2,
      countOfQueuedSimulations: 2,
      idOfActiveSimulation: "simulation-1",
      trialSlotCapacity: 4,
    };
    expect(SCHEMA_OF_SIMULATION_QUEUE_STATUS.safeParse(status).success).toBe(true);
    expect(
      SCHEMA_OF_SIMULATION_QUEUE_STATUS.safeParse({ ...status, countOfLeasedTrialSlots: 5 })
        .success,
    ).toBe(false);
  });

  it("parses valid trial results and safely ignores malformed result JSON", () => {
    const result = {
      countOfPlayoutMoves: 12,
      countOfSetupMoves: 0,
      durationInMilliseconds: 250,
      endType: "Decision",
      mappingsOfPlayersToAgentsAtCompletion: [
        { numberOfPlayer: NUMBER_OF_PLAYER_ONE, slotOfAgent: 0 },
      ],
      mappingsOfPlayersToAgentsAtInitialization: [
        { numberOfPlayer: NUMBER_OF_PLAYER_ONE, slotOfAgent: 0 },
      ],
      numberOfWinningPlayer: NUMBER_OF_PLAYER_ONE,
      ranking: [{ numberOfPlayer: NUMBER_OF_PLAYER_ONE, rank: 1 }],
      serializedMoves: ["move-1"],
      terminationReason: "gameEnded",
      timingsOfAgents: [
        { countOfDecisions: 1, slotOfAgent: 0, totalThinkingTimeInMilliseconds: 12 },
      ],
      turnsOfPlayers: [{ countOfTurns: 1, numberOfPlayer: NUMBER_OF_PLAYER_ONE }],
    };
    expect(SCHEMA_OF_RESULT_OF_TRIAL.safeParse(result).success).toBe(true);
    expect(parseResultOfTrial(JSON.stringify(result))?.numberOfWinningPlayer).toBe(
      NUMBER_OF_PLAYER_ONE,
    );
    expect(parseResultOfTrial("not-json")).toBeNull();
    expect(parseResultOfTrial(null)).toBeNull();
    expect(
      SCHEMA_OF_RESULT_OF_TRIAL.safeParse({ ...result, terminationReason: "unknown" }).success,
    ).toBe(false);
  });
});
