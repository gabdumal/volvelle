import { describe, expect, it } from "vite-plus/test";

import {
  SCHEMA_OF_FORM_OF_SIMULATION,
  createDefaultValuesOfFormOfSimulation,
  createRequestOfSimulation,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import {
  DEFAULT_COUNT_OF_TRIALS,
  MAXIMUM_VALUE_OF_I32,
  MAXIMUM_VALUE_OF_U32,
  PLAYER_NUMBER_OFFSET,
} from "@/features/simulations/model/constants-of-simulation";
import { AT_LEAST_ONE, EMPTY } from "@/shared/lib/utils";

const NUMBER_OF_SECOND_PLAYER = PLAYER_NUMBER_OFFSET + AT_LEAST_ONE;
const COUNT_OF_PLAYERS = NUMBER_OF_SECOND_PLAYER;
const ID_OF_VARIANT = "variant-1";
const INVALID_NON_INTEGER_LIMIT = "1.5";
const NUMBER_OF_TRIALS = DEFAULT_COUNT_OF_TRIALS;
const NUMBER_OF_MAX_TURNS = "200";
const ITERATIONS_PER_MOVE = 20;
const SECONDS_PER_MOVE = 1.5;

const VALID_ASSIGNMENT = {
  leniency: "",
  maxIterationsPerMove: "",
  maxSearchDepthPerMove: "",
  maxSecondsPerMove: "",
  registeredAgentName: "Random",
};

const VALID_VALUES = {
  assignments: [VALID_ASSIGNMENT, { ...VALID_ASSIGNMENT, registeredAgentName: "UCT" }],
  countOfTrialsRequested: NUMBER_OF_TRIALS,
  maxTurnsPerPlayer: "",
  name: "Baseline matchup",
  notes: "",
};

describe("Simulation creation form schema", () => {
  it("creates one empty player assignment per game player", () => {
    const values = createDefaultValuesOfFormOfSimulation(COUNT_OF_PLAYERS);

    expect(values.assignments).toHaveLength(COUNT_OF_PLAYERS);
    expect(values.assignments.every((assignment) => assignment.registeredAgentName === "")).toBe(
      true,
    );
    expect(values.countOfTrialsRequested).toBe(NUMBER_OF_TRIALS);
  });

  it("accepts valid simulation values and optional Ludii defaults", () => {
    expect(SCHEMA_OF_FORM_OF_SIMULATION.safeParse(VALID_VALUES).success).toBe(true);
  });

  it("rejects invalid trial counts, player limits, and missing agents", () => {
    expect(
      SCHEMA_OF_FORM_OF_SIMULATION.safeParse({
        ...VALID_VALUES,
        countOfTrialsRequested: String(EMPTY),
      }).success,
    ).toBe(false);
    expect(
      SCHEMA_OF_FORM_OF_SIMULATION.safeParse({
        ...VALID_VALUES,
        assignments: [
          {
            ...VALID_ASSIGNMENT,
            maxIterationsPerMove: INVALID_NON_INTEGER_LIMIT,
            registeredAgentName: "Random",
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      SCHEMA_OF_FORM_OF_SIMULATION.safeParse({
        ...VALID_VALUES,
        assignments: [{ ...VALID_ASSIGNMENT, registeredAgentName: "" }],
      }).success,
    ).toBe(false);
  });

  it("rejects Ludii limits outside the signed 32-bit API range while retaining unsigned trial counts", () => {
    const unsupportedLimit = String(MAXIMUM_VALUE_OF_I32 + AT_LEAST_ONE);
    for (const invalidValues of [
      { assignments: [{ ...VALID_ASSIGNMENT, maxIterationsPerMove: unsupportedLimit }] },
      { assignments: [{ ...VALID_ASSIGNMENT, maxSearchDepthPerMove: unsupportedLimit }] },
      { maxTurnsPerPlayer: unsupportedLimit },
    ]) {
      expect(
        SCHEMA_OF_FORM_OF_SIMULATION.safeParse({ ...VALID_VALUES, ...invalidValues }).success,
      ).toBe(false);
    }
    expect(
      SCHEMA_OF_FORM_OF_SIMULATION.safeParse({
        ...VALID_VALUES,
        countOfTrialsRequested: String(MAXIMUM_VALUE_OF_U32),
      }).success,
    ).toBe(true);
  });

  it("maps validated form values to the generated create-command contract", () => {
    const values = {
      ...VALID_VALUES,
      assignments: [
        { ...VALID_ASSIGNMENT, maxIterationsPerMove: String(ITERATIONS_PER_MOVE) },
        {
          ...VALID_ASSIGNMENT,
          maxSecondsPerMove: String(SECONDS_PER_MOVE),
          registeredAgentName: "UCT",
        },
      ],
      maxTurnsPerPlayer: NUMBER_OF_MAX_TURNS,
    };
    const request = createRequestOfSimulation(ID_OF_VARIANT, values);

    expect(request).toEqual({
      assignments: [
        {
          leniency: null,
          maxIterationsPerMove: ITERATIONS_PER_MOVE,
          maxSearchDepthPerMove: null,
          maxSecondsPerMove: null,
          numberOfPlayer: PLAYER_NUMBER_OFFSET,
          parametersJson: null,
          registeredAgentName: "Random",
        },
        {
          leniency: null,
          maxIterationsPerMove: null,
          maxSearchDepthPerMove: null,
          maxSecondsPerMove: SECONDS_PER_MOVE,
          numberOfPlayer: NUMBER_OF_SECOND_PLAYER,
          parametersJson: null,
          registeredAgentName: "UCT",
        },
      ],
      countOfTrialsRequested: Number(NUMBER_OF_TRIALS),
      idOfVariant: ID_OF_VARIANT,
      maxTurnsPerPlayer: Number(NUMBER_OF_MAX_TURNS),
      name: "Baseline matchup",
      notes: "",
    });
  });
});
