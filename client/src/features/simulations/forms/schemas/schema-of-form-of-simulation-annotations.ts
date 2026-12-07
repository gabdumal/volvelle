import { z } from "zod";

import type { ResponseOfSimulationDetails } from "@/shared/api/generated/simulations/commands";

import { RULES_OF_SIMULATION } from "@/shared/api/generated/simulations/rules";
import { createSchemaOfEntityName } from "@/shared/forms/schemas/schema-of-entity-name";
import { createSchemaOfEntityNotes } from "@/shared/forms/schemas/schema-of-entity-notes";

const SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS = z.object({
  name: createSchemaOfEntityName("simulation", RULES_OF_SIMULATION.name),
  notes: createSchemaOfEntityNotes(RULES_OF_SIMULATION.notes.maxGraphemes),
});

type ValuesOfFormOfSimulationAnnotations = z.output<
  typeof SCHEMA_OF_FORM_OF_SIMULATION_ANNOTATIONS
>;

const FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS = ["name", "notes"] as const;
type FieldOfFormOfSimulationAnnotations = (typeof FIELDS_OF_FORM_OF_SIMULATION_ANNOTATIONS)[number];

const getValuesOfFormOfSimulationAnnotations = (
  simulation: ResponseOfSimulationDetails,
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
