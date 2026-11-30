import { z } from "zod";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { countGraphemes } from "@/shared/lib/strings";

const SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS = z.object({
  name: z
    .string()
    .refine(
      (value) => countGraphemes(value.trim()) <= RULES_OF_VARIANT.name.maxGraphemes,
      `The name cannot exceed ${RULES_OF_VARIANT.name.maxGraphemes} graphemes.`,
    ),
  notes: z
    .string()
    .refine(
      (value) => countGraphemes(value) <= RULES_OF_VARIANT.notes.maxGraphemes,
      `Notes must be ${RULES_OF_VARIANT.notes.maxGraphemes} graphemes or fewer.`,
    ),
});

type ValuesOfFormOfVariantAnnotations = z.output<typeof SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS>;

const FIELDS_OF_FORM_OF_VARIANT_ANNOTATIONS = ["name", "notes"] as const;
type FieldOfFormOfVariantAnnotations = (typeof FIELDS_OF_FORM_OF_VARIANT_ANNOTATIONS)[number];

const getValuesOfFormOfVariantAnnotations = (
  variant: DtoOfVariant,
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
