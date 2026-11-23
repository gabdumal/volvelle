import type { Prototype, PrototypeSummary } from "@entities/entity-types";
import type {
  DtoOfPrototype,
  DtoOfPrototypeSummary,
} from "@shared/api/generated/client_lib/features/prototypes/interface/dto";

import { ENTITY_KEY } from "@entities/entity-key";

const isPrototype = (value: unknown): value is Prototype => {
  if (typeof value !== "object") {
    return false;
  }

  if (value === null) {
    return false;
  }

  if (!("id" in value)) {
    return false;
  }

  if (typeof value.id !== "string") {
    return false;
  }

  if (!("idOfProject" in value)) {
    return false;
  }

  if (typeof value.idOfProject !== "string") {
    return false;
  }

  if (!("name" in value)) {
    return false;
  }

  if (typeof value.name !== "string") {
    return false;
  }

  if (!("description" in value)) {
    return false;
  }

  if (typeof value.description !== "string") {
    return false;
  }

  if (!("ludeme" in value)) {
    return false;
  }

  if (typeof value.ludeme !== "string") {
    return false;
  }

  if (!("kind" in value)) {
    return false;
  }

  return value.kind === ENTITY_KEY.PROTOTYPE;
};

const adapterOfPrototype = {
  fromDto: (dto: DtoOfPrototype): Prototype => ({ ...dto, kind: ENTITY_KEY.PROTOTYPE }),
  summaryFromDto: (dto: DtoOfPrototypeSummary): PrototypeSummary => ({
    ...dto,
    kind: ENTITY_KEY.PROTOTYPE,
  }),
};

export { adapterOfPrototype, isPrototype };
