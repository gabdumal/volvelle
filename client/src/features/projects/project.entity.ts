import { defineEntity } from "@/entities/definition-of-entity";
import { ENTITY_KEY } from "@/entities/entity-key";
import { NAMES_OF_PROJECT, RULES_OF_PROJECT } from "@/shared/api/generated";

const DEFINITION_OF_PROJECT = defineEntity({
  capabilities: { create: true, delete: true, search: true, update: true },
  key: ENTITY_KEY.PROJECT,
  names: NAMES_OF_PROJECT,
  rules: RULES_OF_PROJECT,
});

export { DEFINITION_OF_PROJECT };
