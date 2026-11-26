import type { StandardSchemaV1 } from "@tanstack/react-form";

import { z } from "zod";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { RULES_OF_PROJECT } from "@/shared/api/generated/projects/rules";
import { countGraphemes } from "@/shared/lib/strings";

const SCHEMA_OF_FORM_OF_PROJECT = z.object({
  name: z.string().refine((value) => {
    const graphemes = countGraphemes(value.trim());
    return (
      graphemes >= RULES_OF_PROJECT.name.minGraphemes &&
      graphemes <= RULES_OF_PROJECT.name.maxGraphemes
    );
  }, `Project names must contain between ${RULES_OF_PROJECT.name.minGraphemes} and ${RULES_OF_PROJECT.name.maxGraphemes} graphemes.`),
  notes: z
    .string()
    .refine(
      (value) => countGraphemes(value) <= RULES_OF_PROJECT.notes.maxGraphemes,
      `Notes must be ${RULES_OF_PROJECT.notes.maxGraphemes} graphemes or fewer.`,
    ),
});

type ValuesOfFormOfProject = z.output<typeof SCHEMA_OF_FORM_OF_PROJECT>;

const VALIDATOR_OF_FORM_OF_PROJECT: StandardSchemaV1<ValuesOfFormOfProject, unknown> =
  SCHEMA_OF_FORM_OF_PROJECT;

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

export {
  DEFAULT_VALUES_OF_FORM_OF_PROJECT,
  getValuesOfFormOfProject,
  SCHEMA_OF_FORM_OF_PROJECT,
  VALIDATOR_OF_FORM_OF_PROJECT,
};
export type { ValuesOfFormOfProject };
