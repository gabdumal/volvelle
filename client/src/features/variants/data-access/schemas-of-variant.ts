import { z } from "zod";

import type {
  ItemOfOption_Serialize,
  OptionDefinitionOfOrigin,
  OptionOfPrototype_Serialize,
  OptionSelection,
  OriginDefinitionOfPrototype,
  OriginOfVariant,
  RequestToCreateVariant_Deserialize,
  ResponseOfPrototypeConfiguration_Serialize,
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
  idOfOption: SCHEMA_OF_ENTITY_ID,
  idOfOptionItem: SCHEMA_OF_ENTITY_ID,
}) satisfies z.ZodType<OptionSelection>;

const SCHEMA_OF_ITEM_OF_OPTION = z.object({
  declarationOrder: z.number().int().nonnegative(),
  description: z.string().nullable(),
  id: SCHEMA_OF_ENTITY_ID,
  name: z.string(),
}) satisfies z.ZodType<ItemOfOption_Serialize>;

const SCHEMA_OF_OPTION_OF_PROTOTYPE = z.object({
  declarationOrder: z.number().int().nonnegative(),
  id: SCHEMA_OF_ENTITY_ID,
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  items: z.array(SCHEMA_OF_ITEM_OF_OPTION),
  name: z.string(),
}) satisfies z.ZodType<OptionOfPrototype_Serialize>;

const SCHEMA_OF_OPTION_DEFINITION_OF_ORIGIN = z.object({
  idOfBaseItem: SCHEMA_OF_ENTITY_ID,
  idOfOption: SCHEMA_OF_ENTITY_ID,
  idsOfAllowedItems: z.array(SCHEMA_OF_ENTITY_ID),
  selectionMode: z.enum(["fixed", "variation"]),
}) satisfies z.ZodType<OptionDefinitionOfOrigin>;

const SCHEMA_OF_ORIGIN_DEFINITION_OF_PROTOTYPE = z.object({
  declarationOrder: z.number().int().nonnegative(),
  displayName: z.string(),
  id: SCHEMA_OF_ENTITY_ID,
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  kind: z.enum(["defaultGame", "ruleset"]),
  options: z.array(SCHEMA_OF_OPTION_DEFINITION_OF_ORIGIN),
}) satisfies z.ZodType<OriginDefinitionOfPrototype>;

const SCHEMA_OF_PROTOTYPE_CONFIGURATION = z.object({
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  options: z.array(SCHEMA_OF_OPTION_OF_PROTOTYPE),
  originDefinitions: z.array(SCHEMA_OF_ORIGIN_DEFINITION_OF_PROTOTYPE),
}) satisfies z.ZodType<ResponseOfPrototypeConfiguration_Serialize>;

const SCHEMA_OF_ORIGIN_OF_VARIANT = z.object({
  displayName: z.string(),
  idOfOriginDefinition: SCHEMA_OF_ENTITY_ID,
  kind: z.enum(["defaultGame", "ruleset"]),
}) satisfies z.ZodType<OriginOfVariant>;

const SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST = z.object({
  fingerprint: z.string().min(MINIMUM_LENGTH_OF_FINGERPRINT),
  id: SCHEMA_OF_ENTITY_ID,
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  isActive: z.boolean(),
  name: SCHEMA_OF_VARIANT_NAME.nullable(),
  notes: SCHEMA_OF_VARIANT_NOTES,
  optionSelections: z.array(SCHEMA_OF_OPTION_SELECTION),
  origins: z.array(SCHEMA_OF_ORIGIN_OF_VARIANT),
}) satisfies z.ZodType<VariantInPrototypeList_Serialize>;

const SCHEMA_OF_VARIANT_UPDATE = z.object({
  fingerprint: z.string().min(MINIMUM_LENGTH_OF_FINGERPRINT),
  id: SCHEMA_OF_ENTITY_ID,
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  isActive: z.boolean(),
  name: SCHEMA_OF_VARIANT_NAME.nullable(),
  notes: SCHEMA_OF_VARIANT_NOTES,
  optionSelections: z.array(SCHEMA_OF_OPTION_SELECTION),
  origins: z.array(SCHEMA_OF_ORIGIN_OF_VARIANT),
}) satisfies z.ZodType<ResponseOfVariantUpdate_Serialize>;

const SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS = z.object({
  defaultOriginDefinition: SCHEMA_OF_ORIGIN_DEFINITION_OF_PROTOTYPE,
  idOfPrototype: SCHEMA_OF_ENTITY_ID,
  options: z.array(SCHEMA_OF_OPTION_OF_PROTOTYPE),
}) satisfies z.ZodType<ResponseOfVariantCreationRequirements_Serialize>;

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
  SCHEMA_OF_OPTION_DEFINITION_OF_ORIGIN,
  SCHEMA_OF_OPTION_OF_PROTOTYPE,
  SCHEMA_OF_OPTION_SELECTION,
  SCHEMA_OF_ORIGIN_DEFINITION_OF_PROTOTYPE,
  SCHEMA_OF_ORIGIN_OF_VARIANT,
  SCHEMA_OF_PROTOTYPE_CONFIGURATION,
  SCHEMA_OF_REQUEST_TO_CREATE_VARIANT,
  SCHEMA_OF_VARIANT_CREATION,
  SCHEMA_OF_VARIANT_CREATION_REQUIREMENTS,
  SCHEMA_OF_VARIANT_IN_PROTOTYPE_LIST,
  SCHEMA_OF_VARIANT_UPDATE,
};
