import { z } from "zod";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { RULES_OF_PROJECT } from "@/shared/api/generated/projects/rules";
import { createSchemaOfEntityName } from "@/shared/forms/schemas/schema-of-entity-name";
import { countGraphemes } from "@/shared/lib/strings";

const SCHEMA_OF_FORM_OF_PROJECT = z.object({
  name: createSchemaOfEntityName("project", RULES_OF_PROJECT.name),
  notes: z
    .string()
    .refine(
      (value) => countGraphemes(value) <= RULES_OF_PROJECT.notes.maxGraphemes,
      `Notes must be ${RULES_OF_PROJECT.notes.maxGraphemes} graphemes or fewer.`,
    ),
});

type ValuesOfFormOfProject = z.output<typeof SCHEMA_OF_FORM_OF_PROJECT>;

const DEFAULT_VALUES_OF_FORM_OF_PROJECT: ValuesOfFormOfProject = {
  name: "",
  notes: "",
};

const getValuesOfFormOfProject = (
  project: Pick<DtoOfProject, "name" | "notes">,
): ValuesOfFormOfProject => ({
  name: project.name,
  notes: project.notes,
});

export { DEFAULT_VALUES_OF_FORM_OF_PROJECT, getValuesOfFormOfProject, SCHEMA_OF_FORM_OF_PROJECT };
export type { ValuesOfFormOfProject };
