import type { z } from "zod";

import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
import { createSchemaOfEntityDetails } from "@/shared/forms/schemas/schema-of-entity-details";

const SCHEMA_OF_PROJECT_FORM = createSchemaOfEntityDetails(DEFINITION_OF_PROJECT);

type ValuesOfProjectForm = z.output<typeof SCHEMA_OF_PROJECT_FORM>;

export { SCHEMA_OF_PROJECT_FORM };
export type { ValuesOfProjectForm };
