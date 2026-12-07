import { z } from "zod";

import type { VariantInPrototypeList } from "@/shared/api/generated/variants/commands";

import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { createSchemaOfEntityNotes } from "@/shared/forms/schemas/schema-of-entity-notes";
import { createSchemaOfTextWithMaxGraphemes } from "@/shared/forms/schemas/schema-of-text-with-max-graphemes";

const SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS = z.object({
  name: createSchemaOfTextWithMaxGraphemes({
    maxGraphemes: RULES_OF_VARIANT.name.maxGraphemes,
    message: `The name cannot exceed ${RULES_OF_VARIANT.name.maxGraphemes} graphemes.`,
    normalize: (value) => value.trim(),
  }),
  notes: createSchemaOfEntityNotes(RULES_OF_VARIANT.notes.maxGraphemes),
});

type ValuesOfFormOfVariantAnnotations = z.output<typeof SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS>;

const FIELDS_OF_FORM_OF_VARIANT_ANNOTATIONS = ["name", "notes"] as const;
type FieldOfFormOfVariantAnnotations = (typeof FIELDS_OF_FORM_OF_VARIANT_ANNOTATIONS)[number];

const getValuesOfFormOfVariantAnnotations = (
  variant: VariantInPrototypeList,
): ValuesOfFormOfVariantAnnotations => ({
  name: variant.name ?? "",
  notes: variant.notes,
});

export {
  FIELDS_OF_FORM_OF_VARIANT_ANNOTATIONS,
  getValuesOfFormOfVariantAnnotations,
  SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS,
};
export type { FieldOfFormOfVariantAnnotations, ValuesOfFormOfVariantAnnotations };
