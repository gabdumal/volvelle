import { z } from "zod";

import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { createSchemaOfEntityDetails } from "@/shared/forms/schemas/schema-of-entity-details";
import { AT_LEAST_ONE } from "@/shared/lib/utils";

const SCHEMA_OF_PROTOTYPE_DETAILS = createSchemaOfEntityDetails(DEFINITION_OF_PROTOTYPE);
const SCHEMA_OF_PROTOTYPE_CREATION = SCHEMA_OF_PROTOTYPE_DETAILS.extend({
  ludeme: z.string().min(AT_LEAST_ONE, "Choose a Ludii source file before creating the prototype."),
});
type ValuesOfPrototypeCreationForm = z.output<typeof SCHEMA_OF_PROTOTYPE_CREATION>;
type ValuesOfPrototypeEditForm = z.output<typeof SCHEMA_OF_PROTOTYPE_DETAILS>;

export { SCHEMA_OF_PROTOTYPE_DETAILS, SCHEMA_OF_PROTOTYPE_CREATION };
export type { ValuesOfPrototypeCreationForm, ValuesOfPrototypeEditForm };
