import { z } from "zod";

import type {
  DtoOfVariant,
  DtoOfVariantCatalogue,
  VariantCatalogueDiagnostic,
  VariantOrigin,
} from "@/shared/api/generated/variants/commands";

import { SCHEMA_OF_ENTITY_ID } from "@/shared/api/entity.schemas";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { countGraphemes } from "@/shared/lib/strings";

const MINIMUM_LENGTH_OF_FINGERPRINT = 1;

const SCHEMA_OF_VARIANT_ORIGIN = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("defaultGame") }),
  z.object({
    configurationIndex: z.number().int().nonnegative(),
    heading: z.string(),
    kind: z.literal("ruleset"),
    rulesetDeclarationIndex: z.number().int().nonnegative(),
  }),
  z.object({
    combinationIndex: z.number().int().nonnegative(),
    kind: z.literal("cartesianCombination"),
  }),
]) satisfies z.ZodType<VariantOrigin>;

const SCHEMA_OF_GAME_METADATA = z.object({
  boardSiteCount: z.number().int().nullable(),
  name: z.string().nullable(),
  playerCount: z.number().int().nullable(),
});

const SCHEMA_OF_VARIANT = z.object({
  effectiveOptions: z.array(z.string()),
  fingerprint: z.string().min(MINIMUM_LENGTH_OF_FINGERPRINT),
  gameMetadata: SCHEMA_OF_GAME_METADATA,
  id: SCHEMA_OF_ENTITY_ID,
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  isActive: z.boolean(),
  name: z
    .string()
    .min(RULES_OF_VARIANT.name.minGraphemes)
    .refine((value) => countGraphemes(value) <= RULES_OF_VARIANT.name.maxGraphemes)
    .nullable(),
  notes: z.string().refine((value) => countGraphemes(value) <= RULES_OF_VARIANT.notes.maxGraphemes),
  origins: z.array(SCHEMA_OF_VARIANT_ORIGIN),
  primaryOrigin: SCHEMA_OF_VARIANT_ORIGIN,
}) satisfies z.ZodType<DtoOfVariant>;

const SCHEMA_OF_VARIANT_DIAGNOSTIC = z.object({
  code: z.string(),
  details: z.string().nullable(),
  message: z.string(),
  origins: z.array(SCHEMA_OF_VARIANT_ORIGIN),
  requestedOptions: z.array(z.string()),
  severity: z.enum(["warning", "error"]),
}) satisfies z.ZodType<VariantCatalogueDiagnostic>;

const SCHEMA_OF_VARIANT_CATALOGUE = z.object({
  candidateCount: z.number().int().nonnegative(),
  diagnostics: z.array(SCHEMA_OF_VARIANT_DIAGNOSTIC),
  failedCandidateCount: z.number().int().nonnegative(),
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  successfulCandidateCount: z.number().int().nonnegative(),
  variants: z.array(SCHEMA_OF_VARIANT),
}) satisfies z.ZodType<DtoOfVariantCatalogue>;

export { SCHEMA_OF_VARIANT, SCHEMA_OF_VARIANT_CATALOGUE, SCHEMA_OF_VARIANT_ORIGIN };
