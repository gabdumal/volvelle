import { z } from "zod";

import type { DtoOfSimulation } from "@/shared/api/generated/simulations/commands";

import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import { createSchemaOfEntityName } from "@/shared/forms/schemas/schema-of-entity-name";
import { countGraphemes } from "@/shared/lib/strings";

const SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS = z.object({
  name: createSchemaOfEntityName("simulation", RULES_OF_SIMULATION.name),
  notes: z
    .string()
    .refine(
      (value) => countGraphemes(value) <= RULES_OF_SIMULATION.notes.maxGraphemes,
      `Notes must be ${RULES_OF_SIMULATION.notes.maxGraphemes} graphemes or fewer.`,
    ),
});

type ValuesOfFormOfSimulationAnnotations = z.output<
  typeof SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS
>;

const FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS = ["name", "notes"] as const;
type FieldOfFormOfSimulationAnnotations = (typeof FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS)[number];

const getValuesOfFormOfSimulationAnnotations = (
  simulation: DtoOfSimulation,
): ValuesOfFormOfSimulationAnnotations => ({
  name: simulation.name,
  notes: simulation.notes,
});

export {
  FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS,
  getValuesOfFormOfSimulationAnnotations,
  SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS,
};
export type { FieldOfFormOfSimulationAnnotations, ValuesOfFormOfSimulationAnnotations };
