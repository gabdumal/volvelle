import { z } from "zod";

import type {
  ProjectInListOfProjects,
  ResponseOfProjectDetails,
} from "@/shared/api/generated/projects/commands";

import { RULES_OF_PROJECT } from "@/shared/api/generated/projects/rules";
import { SCHEMA_OF_ENTITY_ID } from "@/shared/api/schemas-of-entity";

const SCHEMA_OF_PROJECT_DETAILS = z.object({
  id: SCHEMA_OF_ENTITY_ID,
  name: z.string().min(RULES_OF_PROJECT.name.minGraphemes),
  notes: z.string(),
}) satisfies z.ZodType<ResponseOfProjectDetails>;

const SCHEMA_OF_PROJECT_IN_LIST_OF_PROJECTS = z.object({
  id: SCHEMA_OF_ENTITY_ID,
  name: z.string().min(RULES_OF_PROJECT.name.minGraphemes),
  notes: z.string(),
}) satisfies z.ZodType<ProjectInListOfProjects>;

const SCHEMA_OF_PROJECT_LIST = z.array(SCHEMA_OF_PROJECT_IN_LIST_OF_PROJECTS);
const SCHEMA_OF_DELETE_PROJECT_RESPONSE = z.null();

export {
  SCHEMA_OF_DELETE_PROJECT_RESPONSE,
  SCHEMA_OF_PROJECT_DETAILS,
  SCHEMA_OF_PROJECT_LIST,
  SCHEMA_OF_PROJECT_IN_LIST_OF_PROJECTS,
};
