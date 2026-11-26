import type { StandardSchemaV1 } from "@tanstack/react-form";

import { z } from "zod";

import { RULES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/rules";
import { countGraphemes } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

const SCHEMA_OF_FORM_OF_PROTOTYPE = z.object({
  content: z
    .string()
    .refine((value) => value.trim().length > EMPTY, "A Ludii description is required."),
  name: z.string().refine((value) => {
    const graphemes = countGraphemes(value.trim());
    return (
      graphemes >= RULES_OF_PROTOTYPE.name.minGraphemes &&
      graphemes <= RULES_OF_PROTOTYPE.name.maxGraphemes
    );
  }, `Prototype names must contain between ${RULES_OF_PROTOTYPE.name.minGraphemes} and ${RULES_OF_PROTOTYPE.name.maxGraphemes} graphemes.`),
  notes: z
    .string()
    .refine(
      (value) => countGraphemes(value) <= RULES_OF_PROTOTYPE.notes.maxGraphemes,
      `Notes must be ${RULES_OF_PROTOTYPE.notes.maxGraphemes} graphemes or fewer.`,
    ),
});

type ValuesOfFormOfPrototype = z.output<typeof SCHEMA_OF_FORM_OF_PROTOTYPE>;

const VALIDATOR_OF_FORM_OF_PROTOTYPE: StandardSchemaV1<ValuesOfFormOfPrototype, unknown> =
  SCHEMA_OF_FORM_OF_PROTOTYPE;

const DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE: ValuesOfFormOfPrototype = {
  content: "",
  name: "",
  notes: "",
};

export {
  DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  SCHEMA_OF_FORM_OF_PROTOTYPE,
  VALIDATOR_OF_FORM_OF_PROTOTYPE,
};
export type { ValuesOfFormOfPrototype };
