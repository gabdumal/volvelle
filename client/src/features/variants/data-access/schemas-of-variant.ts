import { z } from "zod";

import type {
  DiagnosticOfVariantCatalogue,
  DtoOfCatalogueOfVariants,
  DtoOfVariant,
  OriginOfVariant,
} from "@/shared/api/generated/variants/commands";

import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { SCHEMA_OF_ENTITY_ID } from "@/shared/api/schemas-of-entity";
import { countGraphemes } from "@/shared/lib/strings";

const MINIMUM_LENGTH_OF_FINGERPRINT = 1;

const SCHEMA_OF_ORIGIN_OF_VARIANT = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("defaultGame") }),
  z.object({
    heading: z.string(),
    indexOfConfiguration: z.number().int().nonnegative(),
    indexOfDeclaration: z.number().int().nonnegative(),
    kind: z.literal("ruleset"),
  }),
  z.object({
    indexOfCombination: z.number().int().nonnegative(),
    kind: z.literal("cartesianCombination"),
  }),
]) satisfies z.ZodType<OriginOfVariant>;

const SCHEMA_OF_METADATA_OF_GAME = z.object({
  countOfBoardSites: z.number().int().nullable(),
  countOfPlayers: z.number().int().nullable(),
  name: z.string().nullable(),
});

const SCHEMA_OF_VARIANT = z.object({
  fingerprint: z.string().min(MINIMUM_LENGTH_OF_FINGERPRINT),
  id: SCHEMA_OF_ENTITY_ID,
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  isActive: z.boolean(),
  metadataOfGame: SCHEMA_OF_METADATA_OF_GAME,
  name: z
    .string()
    .min(RULES_OF_VARIANT.name.minGraphemes)
    .refine((value) => countGraphemes(value) <= RULES_OF_VARIANT.name.maxGraphemes)
    .nullable(),
  notes: z.string().refine((value) => countGraphemes(value) <= RULES_OF_VARIANT.notes.maxGraphemes),
  optionsInEffect: z.array(z.string()),
  origins: z.array(SCHEMA_OF_ORIGIN_OF_VARIANT),
  primaryOrigin: SCHEMA_OF_ORIGIN_OF_VARIANT,
}) satisfies z.ZodType<DtoOfVariant>;

const SCHEMA_OF_DIAGNOSTIC_OF_VARIANT_CATALOGUE = z.object({
  code: z.string(),
  details: z.string().nullable(),
  message: z.string(),
  optionsOfRequest: z.array(z.string()),
  origins: z.array(SCHEMA_OF_ORIGIN_OF_VARIANT),
  severity: z.enum(["warning", "error"]),
}) satisfies z.ZodType<DiagnosticOfVariantCatalogue>;

const SCHEMA_OF_CATALOGUE_OF_VARIANTS = z.object({
  countOfCandidates: z.number().int().nonnegative(),
  countOfFailedCandidates: z.number().int().nonnegative(),
  countOfSuccessfulCandidates: z.number().int().nonnegative(),
  diagnostics: z.array(SCHEMA_OF_DIAGNOSTIC_OF_VARIANT_CATALOGUE),
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  variants: z.array(SCHEMA_OF_VARIANT),
}) satisfies z.ZodType<DtoOfCatalogueOfVariants>;

export { SCHEMA_OF_VARIANT, SCHEMA_OF_CATALOGUE_OF_VARIANTS, SCHEMA_OF_ORIGIN_OF_VARIANT };
