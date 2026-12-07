import { z } from "zod";

import type {
  CategoryOfOriginDefinition,
  OriginDefinitionOfPrototype,
  ResponseOfPrototypeConfiguration,
} from "@/features/variants/model/prototype-configuration";
import type {
  DiagnosticOfAutomaticVariantMaterialization_Serialize,
  MetadataOfGame_Serialize,
  OptionCategoryOfPrototype_Serialize,
  OptionItemOfCategory_Serialize,
  OptionSelection,
  OriginOfVariant,
  RequestToCreateVariant_Deserialize,
  ResponseOfAutomaticVariantMaterialization_Serialize,
  ResponseOfVariantCreationRequirements_Serialize,
  ResponseOfVariantCreation_Serialize,
  ResponseOfVariantUpdate_Serialize,
  VariantInPrototypeList_Serialize,
} from "@/shared/api/generated/variants/commands";

import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { SCHEMA_OF_ENTITY_ID } from "@/shared/api/schemas-of-entity";
import { countGraphemes } from "@/shared/lib/strings";

const MINIMUM_LENGTH_OF_FINGERPRINT = 1;
const LENGTH_OF_EMPTY_STRING = 0;

const SCHEMA_OF_VARIANT_NAME = z
  .string()
  .min(RULES_OF_VARIANT.name.minGraphemes)
  .refine((value) => value.trim().length > LENGTH_OF_EMPTY_STRING)
  .refine((value) => countGraphemes(value) <= RULES_OF_VARIANT.name.maxGraphemes);

const SCHEMA_OF_VARIANT_NOTES = z
  .string()
  .refine((value) => countGraphemes(value) <= RULES_OF_VARIANT.notes.maxGraphemes);

const SCHEMA_OF_OPTION_SELECTION = z.object({
  idOfOptionCategory: SCHEMA_OF_ENTITY_ID,
  idOfOptionItem: SCHEMA_OF_ENTITY_ID,
}) satisfies z.ZodType<OptionSelection>;

const SCHEMA_OF_OPTION_ITEM_OF_CATEGORY = z.object({
  arguments: z.array(z.object({ expression: z.string(), name: z.string() })),
  declarationOrder: z.number().int().nonnegative(),
  description: z.string().nullable(),
  headingsOfMenu: z.array(z.string()),
  id: SCHEMA_OF_ENTITY_ID,
  priority: z.number().int(),
  selection: z.string(),
}) satisfies z.ZodType<OptionItemOfCategory_Serialize>;

const SCHEMA_OF_OPTION_CATEGORY_OF_PROTOTYPE = z.object({
  declarationOrder: z.number().int().nonnegative(),
  heading: z.string(),
  id: SCHEMA_OF_ENTITY_ID,
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  items: z.array(SCHEMA_OF_OPTION_ITEM_OF_CATEGORY),
  tag: z.string(),
  tagsOfArguments: z.array(z.string()),
}) satisfies z.ZodType<OptionCategoryOfPrototype_Serialize>;

const SCHEMA_OF_CATEGORY_OF_ORIGIN_DEFINITION = z.object({
  idOfBaseOptionItem: SCHEMA_OF_ENTITY_ID,
  idOfOptionCategory: SCHEMA_OF_ENTITY_ID,
  idsOfAllowedOptionItems: z.array(SCHEMA_OF_ENTITY_ID),
  selectionMode: z.enum(["fixed", "variation"]),
}) satisfies z.ZodType<CategoryOfOriginDefinition>;

const SCHEMA_OF_ORIGIN_DEFINITION_OF_PROTOTYPE = z.object({
  categories: z.array(SCHEMA_OF_CATEGORY_OF_ORIGIN_DEFINITION),
  declarationOrder: z.number().int().nonnegative(),
  displayName: z.string(),
  id: SCHEMA_OF_ENTITY_ID,
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  kind: z.enum(["defaultGame", "ruleset"]),
  priority: z.number().int(),
}) satisfies z.ZodType<OriginDefinitionOfPrototype>;

const SCHEMA_OF_PROTOTYPE_CONFIGURATION = z.object({
  categoriesOfOptions: z.array(SCHEMA_OF_OPTION_CATEGORY_OF_PROTOTYPE),
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  originDefinitions: z.array(SCHEMA_OF_ORIGIN_DEFINITION_OF_PROTOTYPE),
}) satisfies z.ZodType<ResponseOfPrototypeConfiguration>;

const SCHEMA_OF_ORIGIN_OF_VARIANT = z.object({
  displayName: z.string(),
  idOfOriginDefinition: SCHEMA_OF_ENTITY_ID,
  kind: z.enum(["defaultGame", "ruleset"]),
}) satisfies z.ZodType<OriginOfVariant>;

const SCHEMA_OF_METADATA_OF_GAME = z.object({
  countOfBoardSites: z.number().int().nullable(),
  countOfPlayers: z.number().int().nullable(),
  name: z.string().nullable(),
}) satisfies z.ZodType<MetadataOfGame_Serialize>;

const SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST = z.object({
  fingerprint: z.string().min(MINIMUM_LENGTH_OF_FINGERPRINT),
  id: SCHEMA_OF_ENTITY_ID,
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  isActive: z.boolean(),
  metadataOfGame: SCHEMA_OF_METADATA_OF_GAME,
  name: SCHEMA_OF_VARIANT_NAME.nullable(),
  notes: SCHEMA_OF_VARIANT_NOTES,
  optionSelections: z.array(SCHEMA_OF_OPTION_SELECTION),
  optionsInEffect: z.array(z.string()),
  origins: z.array(SCHEMA_OF_ORIGIN_OF_VARIANT),
}) satisfies z.ZodType<VariantInPrototypeList_Serialize>;

const SCHEMA_OF_VARIANT_UPDATE = z.object({
  fingerprint: z.string().min(MINIMUM_LENGTH_OF_FINGERPRINT),
  id: SCHEMA_OF_ENTITY_ID,
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  isActive: z.boolean(),
  metadataOfGame: SCHEMA_OF_METADATA_OF_GAME,
  name: SCHEMA_OF_VARIANT_NAME.nullable(),
  notes: SCHEMA_OF_VARIANT_NOTES,
  optionSelections: z.array(SCHEMA_OF_OPTION_SELECTION),
  optionsInEffect: z.array(z.string()),
  origins: z.array(SCHEMA_OF_ORIGIN_OF_VARIANT),
}) satisfies z.ZodType<ResponseOfVariantUpdate_Serialize>;

const SCHEMA_OF_DIAGNOSTIC_OF_AUTOMATIC_VARIANT_MATERIALIZATION = z.object({
  code: z.string(),
  details: z.string().nullable(),
  message: z.string(),
  optionsOfRequest: z.array(z.string()),
  origins: z.array(SCHEMA_OF_ORIGIN_OF_VARIANT),
  severity: z.enum(["warning", "error"]),
}) satisfies z.ZodType<DiagnosticOfAutomaticVariantMaterialization_Serialize>;

const SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS = z.object({
  categoriesOfOptions: z.array(SCHEMA_OF_OPTION_CATEGORY_OF_PROTOTYPE),
  defaultOptionsInEffect: z.array(z.string()),
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  metadataOfGame: SCHEMA_OF_METADATA_OF_GAME,
}) satisfies z.ZodType<ResponseOfVariantCreationRequirements_Serialize>;

const SCHEMA_OF_AUTOMATIC_VARIANT_MATERIALIZATION = z.object({
  countOfAutomaticBaseConfigurations: z.number().int().nonnegative(),
  countOfFailedAutomaticBaseConfigurations: z.number().int().nonnegative(),
  countOfSuccessfulAutomaticBaseConfigurations: z.number().int().nonnegative(),
  diagnostics: z.array(SCHEMA_OF_DIAGNOSTIC_OF_AUTOMATIC_VARIANT_MATERIALIZATION),
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
}) satisfies z.ZodType<ResponseOfAutomaticVariantMaterialization_Serialize>;

const SCHEMA_OF_REQUEST_TO_CREATE_VARIANT = z
  .object({
    idOfPrototype: SCHEMA_OF_ENTITY_ID,
    isActive: z.boolean(),
    name: SCHEMA_OF_VARIANT_NAME.nullable().optional(),
    notes: SCHEMA_OF_VARIANT_NOTES,
    optionSelections: z.array(SCHEMA_OF_OPTION_SELECTION),
  })
  .strict() satisfies z.ZodType<RequestToCreateVariant_Deserialize>;

const SCHEMA_OF_VARIANT_CREATION = z.object({
  alreadyExisted: z.boolean(),
  variant: SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST,
}) satisfies z.ZodType<ResponseOfVariantCreation_Serialize>;

export {
  SCHEMA_OF_AUTOMATIC_VARIANT_MATERIALIZATION,
  SCHEMA_OF_CATEGORY_OF_ORIGIN_DEFINITION,
  SCHEMA_OF_ORIGIN_DEFINITION_OF_PROTOTYPE,
  SCHEMA_OF_ORIGIN_OF_VARIANT,
  SCHEMA_OF_PROTOTYPE_CONFIGURATION,
  SCHEMA_OF_REQUEST_TO_CREATE_VARIANT,
  SCHEMA_OF_VARIANT_CREATION,
  SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS,
  SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST,
  SCHEMA_OF_VARIANT_UPDATE,
};
