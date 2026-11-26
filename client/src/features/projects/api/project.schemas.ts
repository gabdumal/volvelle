import { z } from "zod";

import type { DtoOfProject, DtoOfSummaryOfProject } from "@/shared/api/generated/projects/commands";

import { RULES_OF_PROJECT } from "@/shared/api/generated/projects/rules";

const MINIMUM_LENGTH_OF_ENTITY_ID = 1;

const SCHEMA_OF_PROJECT = z.object({
  id: z.string().min(MINIMUM_LENGTH_OF_ENTITY_ID),
  name: z.string().min(RULES_OF_PROJECT.name.minGraphemes),
  notes: z.string(),
}) satisfies z.ZodType<DtoOfProject>;

const SCHEMA_OF_SUMMARY_OF_PROJECT = z.object({
  id: z.string().min(MINIMUM_LENGTH_OF_ENTITY_ID),
  name: z.string().min(RULES_OF_PROJECT.name.minGraphemes),
  notes: z.string(),
}) satisfies z.ZodType<DtoOfSummaryOfProject>;

const SCHEMA_OF_PROJECT_LIST = z.array(SCHEMA_OF_SUMMARY_OF_PROJECT);
const SCHEMA_OF_DELETE_PROJECT_RESPONSE = z.null();

export {
  SCHEMA_OF_DELETE_PROJECT_RESPONSE,
  SCHEMA_OF_PROJECT,
  SCHEMA_OF_PROJECT_LIST,
  SCHEMA_OF_SUMMARY_OF_PROJECT,
};
