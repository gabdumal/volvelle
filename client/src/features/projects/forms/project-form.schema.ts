import type { z } from "zod";

import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { createSchemaOfEntityDetails } from "@shared/forms/schemas/entity-form.schema";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

const SCHEMA_OF_PROJECT_FORM = createSchemaOfEntityDetails(
  PROJECT_DEFINITION.names.singular,
  PROJECT_DEFINITION.rules,
);

type ValuesOfProjectForm = z.output<typeof SCHEMA_OF_PROJECT_FORM>;

export { SCHEMA_OF_PROJECT_FORM };
export type { ValuesOfProjectForm };
