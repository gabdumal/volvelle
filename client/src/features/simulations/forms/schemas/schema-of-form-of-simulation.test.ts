import { describe, expect, it } from "vite-plus/test";

import {
  SCHEMA_OF_FORM_OF_SIMULATION,
  createDefaultValuesOfFormOfSimulation,
  createRequestOfSimulation,
} from "@/features/simulations/forms/schemas/schema-of-form-of-simulation";
import {
  AGENT_NUMBER_OFFSET,
  DEFAULT_COUNT_OF_TRIALS,
  MAXIMUM_VALUE_OF_I32,
  MAXIMUM_VALUE_OF_U32,
} from "@/features/simulations/model/constants-of-simulation";
import { AT_LEAST_ONE, EMPTY } from "@/shared/lib/utils";

const NUMBER_OF_SECOND_AGENT = AGENT_NUMBER_OFFSET + AT_LEAST_ONE;
const COUNT_OF_AGENTS = NUMBER_OF_SECOND_AGENT;
const ID_OF_VARIANT = "variant-1";
const NUMBER_OF_TRIALS = DEFAULT_COUNT_OF_TRIALS;
const NUMBER_OF_MAX_TURNS = "200";
const VALID_AGENT_PARTICIPANT = { registeredAgentName: "Random" };

const VALID_VALUES = {
  agents: [VALID_AGENT_PARTICIPANT, { ...VALID_AGENT_PARTICIPANT, registeredAgentName: "UCT" }],
  countOfTrialsRequested: NUMBER_OF_TRIALS,
  maxTurnsPerPlayer: "",
  name: "Baseline matchup",
  notes: "",
};

describe("Simulation creation form schema", () => {
  it("creates one empty Agent participant per game Player", () => {
    const values = createDefaultValuesOfFormOfSimulation(COUNT_OF_AGENTS);

    expect(values.agents).toHaveLength(COUNT_OF_AGENTS);
    expect(
      values.agents.every((agentParticipant) => agentParticipant.registeredAgentName === ""),
    ).toBe(true);
    expect(values.countOfTrialsRequested).toBe(NUMBER_OF_TRIALS);
  });

  it("accepts valid simulation values with only the selected registered strategy", () => {
    expect(SCHEMA_OF_FORM_OF_SIMULATION.safeParse(VALID_VALUES).success).toBe(true);
  });

  it("rejects invalid trial counts, turn limits, and missing Agent strategies", () => {
    expect(
      SCHEMA_OF_FORM_OF_SIMULATION.safeParse({
        ...VALID_VALUES,
        countOfTrialsRequested: String(EMPTY),
      }).success,
    ).toBe(false);
    expect(
      SCHEMA_OF_FORM_OF_SIMULATION.safeParse({
        ...VALID_VALUES,
        agents: [{ ...VALID_AGENT_PARTICIPANT, registeredAgentName: "" }],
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
      agents: [
        { ...VALID_AGENT_PARTICIPANT },
        { ...VALID_AGENT_PARTICIPANT, registeredAgentName: "UCT" },
      ],
      maxTurnsPerPlayer: NUMBER_OF_MAX_TURNS,
    };
    const request = createRequestOfSimulation(ID_OF_VARIANT, values);

    expect(request).toEqual({
      agents: [
        {
          numberOfAgent: AGENT_NUMBER_OFFSET,
          registeredAgentName: "Random",
        },
        {
          numberOfAgent: NUMBER_OF_SECOND_AGENT,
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
