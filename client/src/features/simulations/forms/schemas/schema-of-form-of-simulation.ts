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
  PLAYER_NUMBER_OFFSET,
} from "@/features/simulations/model/constants-of-simulation";
import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import { createSchemaOfEntityName } from "@/shared/forms/schemas/schema-of-entity-name";
import { createSchemaOfEntityNotes } from "@/shared/forms/schemas/schema-of-entity-notes";
import { AT_LEAST_ONE, EMPTY } from "@/shared/lib/utils";

const isPositiveU32Input = (value: string): boolean => {
  const parsed = Number(value);
  return (
    value.trim().length > EMPTY &&
    Number.isInteger(parsed) &&
    parsed >= MINIMUM_POSITIVE_VALUE &&
    parsed <= MAXIMUM_VALUE_OF_U32
  );
};

const SCHEMA_OF_OPTIONAL_FINITE_NUMBER_INPUT = z
  .string()
  .refine(
    (value) => value.trim().length === EMPTY || Number.isFinite(Number(value)),
    "Enter a finite number or leave blank to use the Ludii default.",
  );

const SCHEMA_OF_OPTIONAL_POSITIVE_NUMBER_INPUT = z
  .string()
  .refine(
    (value) =>
      value.trim().length === EMPTY || (Number.isFinite(Number(value)) && Number(value) > EMPTY),
    "Enter a positive finite number or leave blank to use the Ludii default.",
  );

const isPositiveI32Input = (value: string): boolean => {
  const parsed = Number(value);
  return (
    value.trim().length > EMPTY &&
    Number.isInteger(parsed) &&
    parsed >= MINIMUM_POSITIVE_VALUE &&
    parsed <= MAXIMUM_VALUE_OF_I32
  );
};

const SCHEMA_OF_OPTIONAL_POSITIVE_I32_INPUT = z
  .string()
  .refine(
    (value) => value.trim().length === EMPTY || isPositiveI32Input(value),
    `Enter a positive integer no greater than ${MAXIMUM_VALUE_OF_I32.toLocaleString()} or leave blank to use the Ludii default.`,
  );

const SCHEMA_OF_REQUIRED_POSITIVE_U32_INPUT = z
  .string()
  .refine(isPositiveU32Input, "Enter a positive 32-bit integer.");

const SCHEMA_OF_ASSIGNMENT_INPUT = z.object({
  leniency: SCHEMA_OF_OPTIONAL_FINITE_NUMBER_INPUT,
  maxIterationsPerMove: SCHEMA_OF_OPTIONAL_POSITIVE_I32_INPUT,
  maxSearchDepthPerMove: SCHEMA_OF_OPTIONAL_POSITIVE_I32_INPUT,
  maxSecondsPerMove: SCHEMA_OF_OPTIONAL_POSITIVE_NUMBER_INPUT,
  registeredAgentName: z.string().min(AT_LEAST_ONE, "Choose a compatible agent for this player."),
});

const SCHEMA_OF_FORM_OF_SIMULATION = z.object({
  assignments: z
    .array(SCHEMA_OF_ASSIGNMENT_INPUT)
    .min(AT_LEAST_ONE, "At least one player assignment is required."),
  countOfTrialsRequested: SCHEMA_OF_REQUIRED_POSITIVE_U32_INPUT,
  maxTurnsPerPlayer: SCHEMA_OF_OPTIONAL_POSITIVE_I32_INPUT,
  name: createSchemaOfEntityName("simulation", RULES_OF_SIMULATION.name),
  notes: createSchemaOfEntityNotes(RULES_OF_SIMULATION.notes.maxGraphemes),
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
  assignments: [],
  countOfTrialsRequested: DEFAULT_COUNT_OF_TRIALS,
  maxTurnsPerPlayer: "",
  name: "",
  notes: "",
};

const createDefaultValuesOfFormOfSimulation = (
  countOfPlayers: number,
): ValuesOfFormOfSimulation => ({
  ...DEFAULT_VALUES_OF_FORM_OF_SIMULATION,
  assignments: Array.from({ length: countOfPlayers }, () => ({
    leniency: "",
    maxIterationsPerMove: "",
    maxSearchDepthPerMove: "",
    maxSecondsPerMove: "",
    registeredAgentName: "",
  })),
});

const parseOptionalNumber = (value: string): number | null =>
  value.trim().length === EMPTY ? null : Number(value);

const parseOptionalInteger = (value: string): number | null => parseOptionalNumber(value);

const createRequestOfSimulation = (
  idOfVariant: string,
  values: ValuesOfFormOfSimulation,
): RequestToCreateSimulationDeserialize => ({
  assignments: values.assignments.map((assignment, index) => ({
    leniency: parseOptionalNumber(assignment.leniency),
    maxIterationsPerMove: parseOptionalInteger(assignment.maxIterationsPerMove),
    maxSearchDepthPerMove: parseOptionalInteger(assignment.maxSearchDepthPerMove),
    maxSecondsPerMove: parseOptionalNumber(assignment.maxSecondsPerMove),
    numberOfPlayer: index + PLAYER_NUMBER_OFFSET,
    parametersJson: null,
    registeredAgentName: assignment.registeredAgentName,
  })),
  countOfTrialsRequested: Number(values.countOfTrialsRequested),
  idOfVariant,
  maxTurnsPerPlayer: parseOptionalInteger(values.maxTurnsPerPlayer),
  name: values.name.trim(),
  notes: values.notes,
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
