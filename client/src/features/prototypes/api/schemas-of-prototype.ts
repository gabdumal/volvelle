import { z } from "zod";

import type {
  DtoOfPrototype,
  DtoOfSummaryOfPrototype,
} from "@/shared/api/generated/prototypes/commands";

import { RULES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/rules";
import { SCHEMA_OF_ENTITY_ID } from "@/shared/api/schemas-of-entity";
import { countGraphemes } from "@/shared/lib/strings";

const SCHEMA_OF_SUMMARY_OF_PROTOTYPE = z.object({
  id: SCHEMA_OF_ENTITY_ID,
  idOfProject: SCHEMA_OF_ENTITY_ID,
  name: z.string().min(RULES_OF_PROTOTYPE.name.minGraphemes),
  notes: z.string(),
}) satisfies z.ZodType<DtoOfSummaryOfPrototype>;

const SCHEMA_OF_PROTOTYPE = SCHEMA_OF_SUMMARY_OF_PROTOTYPE.extend({
  content: z.string(),
  nameOfSourceFile: z
    .string()
    .min(RULES_OF_PROTOTYPE.nameOfSourceFile.minGraphemes)
    .refine((value) => countGraphemes(value) <= RULES_OF_PROTOTYPE.nameOfSourceFile.maxGraphemes),
}) satisfies z.ZodType<DtoOfPrototype>;

const SCHEMA_OF_PROTOTYPE_LIST = z.array(SCHEMA_OF_SUMMARY_OF_PROTOTYPE);
const SCHEMA_OF_DELETE_PROTOTYPE_RESPONSE = z.null();

export {
  SCHEMA_OF_DELETE_PROTOTYPE_RESPONSE,
  SCHEMA_OF_PROTOTYPE,
  SCHEMA_OF_PROTOTYPE_LIST,
  SCHEMA_OF_SUMMARY_OF_PROTOTYPE,
};
