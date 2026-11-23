import { ENTITY_KEY } from "@/entities/entity-key";
import { DEFINITION_OF_PROJECT } from "@/features/projects/project.entity";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/prototype.entity";

const ENTITY_REGISTRY = {
  [ENTITY_KEY.PROJECT]: DEFINITION_OF_PROJECT,
  [ENTITY_KEY.PROTOTYPE]: DEFINITION_OF_PROTOTYPE,
} as const;

export { DEFINITION_OF_PROJECT, DEFINITION_OF_PROTOTYPE, ENTITY_REGISTRY };
