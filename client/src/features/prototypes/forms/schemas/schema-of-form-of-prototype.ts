import { z } from "zod";

import type { ResponseOfPrototypeDetails } from "@/shared/api/generated/prototypes/commands";

import { RULES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/rules";
import { createSchemaOfEntityName } from "@/shared/forms/schemas/schema-of-entity-name";
import { createSchemaOfEntityNotes } from "@/shared/forms/schemas/schema-of-entity-notes";
import { createSchemaOfTextWithMaxGraphemes } from "@/shared/forms/schemas/schema-of-text-with-max-graphemes";
import { AT_LEAST_ONE, EMPTY } from "@/shared/lib/utils";

const schemaOfSourceFileName = createSchemaOfTextWithMaxGraphemes({
  maxGraphemes: RULES_OF_PROTOTYPE.nameOfSourceFile.maxGraphemes,
  message: `The Ludii source filename cannot exceed ${RULES_OF_PROTOTYPE.nameOfSourceFile.maxGraphemes} graphemes.`,
  normalize: (value) => value.trim(),
})
  .trim()
  .min(AT_LEAST_ONE, "A Ludii source filename is required.");

const SCHEMA_OF_FORM_OF_PROTOTYPE = z.object({
  content: z
    .string()
    .refine((value) => value.trim().length > EMPTY, "A Ludii description is required."),
  name: createSchemaOfEntityName("prototype", RULES_OF_PROTOTYPE.name),
  nameOfSourceFile: schemaOfSourceFileName,
  notes: createSchemaOfEntityNotes(RULES_OF_PROTOTYPE.notes.maxGraphemes),
});

type ValuesOfFormOfPrototype = z.output<typeof SCHEMA_OF_FORM_OF_PROTOTYPE>;

const DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE: ValuesOfFormOfPrototype = {
  content: "",
  name: "",
  nameOfSourceFile: "",
  notes: "",
};

const getValuesOfFormOfPrototype = (
  prototype: ResponseOfPrototypeDetails,
): ValuesOfFormOfPrototype => ({
  content: prototype.content,
  name: prototype.name,
  nameOfSourceFile: prototype.nameOfSourceFile,
  notes: prototype.notes,
});

export {
  DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  getValuesOfFormOfPrototype,
  SCHEMA_OF_FORM_OF_PROTOTYPE,
  schemaOfSourceFileName,
};
export type { ValuesOfFormOfPrototype };
