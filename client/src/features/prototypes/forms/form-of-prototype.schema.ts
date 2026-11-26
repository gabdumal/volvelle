import { z } from "zod";

import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { RULES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/rules";
import { createEntityNameSchema } from "@/shared/forms/schemas/entity-name";
import { countGraphemes } from "@/shared/lib/strings";
import { AT_LEAST_ONE, EMPTY } from "@/shared/lib/utils";

const sourceFileNameSchema = z
  .string()
  .trim()
  .min(AT_LEAST_ONE, "A Ludii source filename is required.")
  .refine(
    (value) => countGraphemes(value) <= RULES_OF_PROTOTYPE.sourceFileName.maxGraphemes,
    `The Ludii source filename cannot exceed ${RULES_OF_PROTOTYPE.sourceFileName.maxGraphemes} graphemes.`,
  );

const SCHEMA_OF_FORM_OF_PROTOTYPE = z.object({
  content: z
    .string()
    .refine((value) => value.trim().length > EMPTY, "A Ludii description is required."),
  name: createEntityNameSchema("Prototype", RULES_OF_PROTOTYPE.name),
  notes: z
    .string()
    .refine(
      (value) => countGraphemes(value) <= RULES_OF_PROTOTYPE.notes.maxGraphemes,
      `Notes must be ${RULES_OF_PROTOTYPE.notes.maxGraphemes} graphemes or fewer.`,
    ),
  sourceFileName: sourceFileNameSchema,
});

type ValuesOfFormOfPrototype = z.output<typeof SCHEMA_OF_FORM_OF_PROTOTYPE>;

const DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE: ValuesOfFormOfPrototype = {
  content: "",
  name: "",
  notes: "",
  sourceFileName: "",
};

const getValuesOfFormOfPrototype = (prototype: DtoOfPrototype): ValuesOfFormOfPrototype => ({
  content: prototype.content,
  name: prototype.name,
  notes: prototype.notes,
  sourceFileName: prototype.sourceFileName,
});

export {
  DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  getValuesOfFormOfPrototype,
  SCHEMA_OF_FORM_OF_PROTOTYPE,
  sourceFileNameSchema,
};
export type { ValuesOfFormOfPrototype };
