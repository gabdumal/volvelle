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
  NUMBER_OF_FIRST_PARTICIPANT,
} from "@/features/simulations/model/constants-of-simulation";
import { AT_LEAST_ONE, EMPTY } from "@/shared/lib/utils";

const NUMBER_OF_SECOND_PARTICIPANT = NUMBER_OF_FIRST_PARTICIPANT + AT_LEAST_ONE;
const COUNT_OF_PARTICIPANTS = NUMBER_OF_SECOND_PARTICIPANT;
const ID_OF_VARIANT = "variant-1";
const NUMBER_OF_TRIALS = DEFAULT_COUNT_OF_TRIALS;
const NUMBER_OF_MAX_TURNS = "200";
const VALID_PARTICIPANT = {
  numberOfParticipant: NUMBER_OF_FIRST_PARTICIPANT,
  registeredAgentStrategyName: "Random",
};

const VALID_VALUES = {
  countOfTrialsRequested: NUMBER_OF_TRIALS,
  maxTurnsPerPlayer: "",
  name: "Baseline matchup",
  notes: "",
  participants: [
    VALID_PARTICIPANT,
    {
      ...VALID_PARTICIPANT,
      numberOfParticipant: NUMBER_OF_SECOND_PARTICIPANT,
      registeredAgentStrategyName: "UCT",
    },
  ],
};

describe("Simulation creation form schema", () => {
  it("creates one empty participant per game player", () => {
    const values = createDefaultValuesOfFormOfSimulation(COUNT_OF_PARTICIPANTS);

    expect(values.participants).toHaveLength(COUNT_OF_PARTICIPANTS);
    expect(values.participants.map((participant) => participant.numberOfParticipant)).toEqual([
      NUMBER_OF_FIRST_PARTICIPANT,
      NUMBER_OF_SECOND_PARTICIPANT,
    ]);
    expect(
      values.participants.every((participant) => participant.registeredAgentStrategyName === ""),
    ).toBe(true);
    expect(values.countOfTrialsRequested).toBe(NUMBER_OF_TRIALS);
  });

  it("accepts valid simulation values with only the selected registered strategy", () => {
    expect(SCHEMA_OF_FORM_OF_SIMULATION.safeParse(VALID_VALUES).success).toBe(true);
  });

  it("rejects invalid trial counts, turn limits, and missing agent strategies", () => {
    expect(
      SCHEMA_OF_FORM_OF_SIMULATION.safeParse({
        ...VALID_VALUES,
        countOfTrialsRequested: String(EMPTY),
      }).success,
    ).toBe(false);
    expect(
      SCHEMA_OF_FORM_OF_SIMULATION.safeParse({
        ...VALID_VALUES,
        participants: [{ ...VALID_PARTICIPANT, registeredAgentStrategyName: "" }],
      }).success,
    ).toBe(false);
  });

  it("rejects turn limits outside the signed 32-bit API range while retaining unsigned trial counts", () => {
    const unsupportedLimit = String(MAXIMUM_VALUE_OF_I32 + AT_LEAST_ONE);
    expect(
      SCHEMA_OF_FORM_OF_SIMULATION.safeParse({
        ...VALID_VALUES,
        maxTurnsPerPlayer: unsupportedLimit,
      }).success,
    ).toBe(false);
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
      maxTurnsPerPlayer: NUMBER_OF_MAX_TURNS,
      participants: [
        { ...VALID_PARTICIPANT },
        {
          ...VALID_PARTICIPANT,
          numberOfParticipant: NUMBER_OF_SECOND_PARTICIPANT,
          registeredAgentStrategyName: "UCT",
        },
      ],
    };
    const request = createRequestOfSimulation(ID_OF_VARIANT, values);

    expect(request).toEqual({
      countOfTrialsRequested: Number(NUMBER_OF_TRIALS),
      idOfVariant: ID_OF_VARIANT,
      maxTurnsPerPlayer: Number(NUMBER_OF_MAX_TURNS),
      name: "Baseline matchup",
      notes: "",
      participants: [
        {
          numberOfParticipant: NUMBER_OF_FIRST_PARTICIPANT,
          registeredAgentStrategyName: "Random",
        },
        {
          numberOfParticipant: NUMBER_OF_SECOND_PARTICIPANT,
          registeredAgentStrategyName: "UCT",
        },
      ],
    });
  });
});
