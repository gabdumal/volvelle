import { z } from "zod";

import type { ResponseOfProjectDetails } from "@/shared/api/generated/projects/commands";

import { RULES_OF_PROJECT } from "@/shared/api/generated/projects/rules";
import { createSchemaOfEntityName } from "@/shared/forms/schemas/schema-of-entity-name";
import { createSchemaOfEntityNotes } from "@/shared/forms/schemas/schema-of-entity-notes";

const SCHEMA_OF_FORM_OF_PROJECT = z.object({
  name: createSchemaOfEntityName("project", RULES_OF_PROJECT.name),
  notes: createSchemaOfEntityNotes(RULES_OF_PROJECT.notes.maxGraphemes),
});

type ValuesOfFormOfProject = z.output<typeof SCHEMA_OF_FORM_OF_PROJECT>;

const DEFAULT_VALUES_OF_FORM_OF_PROJECT: ValuesOfFormOfProject = {
  name: "",
  notes: "",
};

const getValuesOfFormOfProject = (
  project: Pick<ResponseOfProjectDetails, "name" | "notes">,
): ValuesOfFormOfProject => ({
  name: project.name,
  notes: project.notes,
});

export { DEFAULT_VALUES_OF_FORM_OF_PROJECT, getValuesOfFormOfProject, SCHEMA_OF_FORM_OF_PROJECT };
export type { ValuesOfFormOfProject };
