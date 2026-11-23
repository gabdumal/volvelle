import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { createSchemaOfEntityDetails } from "@shared/forms/schemas/entity-form.schema";
import { AT_LEAST_ONE } from "@shared/lib/utils";
import { z } from "zod";

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

const SCHEMA_OF_PROTOTYPE_DETAILS = createSchemaOfEntityDetails(
  PROTOTYPE_DEFINITION.names.singular,
  PROTOTYPE_DEFINITION.rules,
);
const SCHEMA_OF_PROTOTYPE_CREATION = SCHEMA_OF_PROTOTYPE_DETAILS.extend({
  ludeme: z.string().min(AT_LEAST_ONE, "Choose a Ludii source file before creating the prototype."),
});
type ValuesOfPrototypeCreationForm = z.output<typeof SCHEMA_OF_PROTOTYPE_CREATION>;
type ValuesOfPrototypeEditForm = z.output<typeof SCHEMA_OF_PROTOTYPE_DETAILS>;

export { SCHEMA_OF_PROTOTYPE_DETAILS, SCHEMA_OF_PROTOTYPE_CREATION };
export type { ValuesOfPrototypeCreationForm, ValuesOfPrototypeEditForm };
