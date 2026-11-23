import { defineEntity } from "@/entities/definition-of-entity";
import { ENTITY_KEY } from "@/entities/entity-key";
import { NAMES_OF_PROTOTYPE, RULES_OF_PROTOTYPE } from "@/shared/api/generated";

const DEFINITION_OF_PROTOTYPE = defineEntity({
  capabilities: { create: true, delete: true, search: true, update: true },
  key: ENTITY_KEY.PROTOTYPE,
  names: NAMES_OF_PROTOTYPE,
  rules: RULES_OF_PROTOTYPE,
  source: { immutableAfterCreation: true },
});

export { DEFINITION_OF_PROTOTYPE };
