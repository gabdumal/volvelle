import type { Prototype, PrototypeSummary } from "@/entities/entity-types";
import type {
  DtoOfPrototype,
  DtoOfPrototypeSummary,
} from "@/shared/api/generated/client_lib/features/prototypes/interface/dto";

import { ENTITY_KEY } from "@/entities/entity-key";
import { isEntityOfDetails } from "@/entities/is-entity-of-details";

const isPrototype = (value: unknown): value is Prototype => {
  if (!isEntityOfDetails(value, ENTITY_KEY.PROTOTYPE)) {
    return false;
  }

  if (!("idOfProject" in value) || typeof value.idOfProject !== "string") {
    return false;
  }

  return "ludeme" in value && typeof value.ludeme === "string";
};

const adapterOfPrototype = {
  fromDto: (dto: DtoOfPrototype): Prototype => ({ ...dto, kind: ENTITY_KEY.PROTOTYPE }),
  summaryFromDto: (dto: DtoOfPrototypeSummary): PrototypeSummary => ({
    ...dto,
    kind: ENTITY_KEY.PROTOTYPE,
  }),
};

export { adapterOfPrototype, isPrototype };
