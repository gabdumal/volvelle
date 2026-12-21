import { z } from "zod";

import type {
  RequestToCreateSimulation_Deserialize as RequestToCreateSimulationDeserialize,
  ResponseOfSimulationDetails,
} from "@/shared/api/generated/simulations/commands";

import {
  DEFAULT_COUNT_OF_TRIALS,
  MAXIMUM_VALUE_OF_I32,
  MAXIMUM_VALUE_OF_U32,
  MINIMUM_POSITIVE_VALUE,
  NUMBER_OF_FIRST_PARTICIPANT,
} from "@/features/simulations/model/constants-of-simulation";
import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import { createSchemaOfEntityName } from "@/shared/forms/schemas/schema-of-entity-name";
import { createSchemaOfEntityNotes } from "@/shared/forms/schemas/schema-of-entity-notes";
import { AT_LEAST_ONE, EMPTY } from "@/shared/lib/utils";

const isPositiveIntegerWithinMaximum = (value: string, maximum: number): boolean => {
  const parsed = Number(value);
  return (
    value.trim().length > EMPTY &&
    Number.isInteger(parsed) &&
    parsed >= MINIMUM_POSITIVE_VALUE &&
    parsed <= maximum
  );
};

const SCHEMA_OF_OPTIONAL_POSITIVE_I32_INPUT = z
  .string()
  .refine(
    (value) =>
      value.trim().length === EMPTY || isPositiveIntegerWithinMaximum(value, MAXIMUM_VALUE_OF_I32),
    `Enter a positive integer no greater than ${MAXIMUM_VALUE_OF_I32.toLocaleString()}, or leave blank for no per-player turn limit.`,
  );

const SCHEMA_OF_REQUIRED_POSITIVE_U32_INPUT = z
  .string()
  .refine(
    (value) => isPositiveIntegerWithinMaximum(value, MAXIMUM_VALUE_OF_U32),
    "Enter a positive 32-bit integer.",
  );

const SCHEMA_OF_PARTICIPANT_INPUT = z.object({
  numberOfParticipant: z.number().int().positive(),
  registeredAgentStrategyName: z
    .string()
    .min(AT_LEAST_ONE, "Choose an Agent for this Participant."),
});

const SCHEMA_OF_FORM_OF_SIMULATION = z.object({
  countOfTrialsRequested: SCHEMA_OF_REQUIRED_POSITIVE_U32_INPUT,
  maxTurnsPerPlayer: SCHEMA_OF_OPTIONAL_POSITIVE_I32_INPUT,
  name: createSchemaOfEntityName("simulation", RULES_OF_SIMULATION.name),
  notes: createSchemaOfEntityNotes(RULES_OF_SIMULATION.notes.maxGraphemes),
  participants: z
    .array(SCHEMA_OF_PARTICIPANT_INPUT)
    .min(AT_LEAST_ONE, "At least one Participant is required."),
});

const SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS = SCHEMA_OF_FORM_OF_SIMULATION.pick({
  name: true,
  notes: true,
});

const FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS = ["name", "notes"] as const;
type FieldOfFormOfSimulationAnnotations = (typeof FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS)[number];
type ValuesOfFormOfSimulationAnnotations = z.output<
  typeof SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS
>;

const getValuesOfFormOfSimulationAnnotations = (
  simulation: ResponseOfSimulationDetails,
): ValuesOfFormOfSimulationAnnotations => ({
  name: simulation.name,
  notes: simulation.notes,
});

type ValuesOfFormOfSimulation = z.input<typeof SCHEMA_OF_FORM_OF_SIMULATION>;

const DEFAULT_VALUES_OF_FORM_OF_SIMULATION: ValuesOfFormOfSimulation = {
  countOfTrialsRequested: DEFAULT_COUNT_OF_TRIALS,
  maxTurnsPerPlayer: "",
  name: "",
  notes: "",
  participants: [],
};

const createDefaultValuesOfFormOfSimulation = (
  countOfPlayers: number,
): ValuesOfFormOfSimulation => ({
  ...DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  participants: Array.from({ length: countOfPlayers }, (_value, indexOfParticipant) => ({
    numberOfParticipant: indexOfParticipant + NUMBER_OF_FIRST_PARTICIPANT,
    registeredAgentStrategyName: "",
  })),
});

const parseOptionalInteger = (value: string): number | null =>
  value.trim().length === EMPTY ? null : Number(value);

const createRequestOfSimulation = (
  idOfVariant: string,
  values: ValuesOfFormOfSimulation,
): RequestToCreateSimulationDeserialize => ({
  countOfTrialsRequested: Number(values.countOfTrialsRequested),
  idOfVariant,
  maxTurnsPerPlayer: parseOptionalInteger(values.maxTurnsPerPlayer),
  name: values.name.trim(),
  notes: values.notes,
  participants: values.participants.map((participant) => ({
    numberOfParticipant: participant.numberOfParticipant,
    registeredAgentStrategyName: participant.registeredAgentStrategyName,
  })),
});

export {
  createDefaultValuesOfFormOfSimulation,
  createRequestOfSimulation,
  DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  getValuesOfFormOfSimulationAnnotations,
  SCHEMA_OF_FORM_OF_SIMULATION,
  SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS,
};
export type {
  FieldOfFormOfSimulationAnnotations,
  ValuesOfFormOfSimulation,
  ValuesOfFormOfSimulationAnnotations,
};
