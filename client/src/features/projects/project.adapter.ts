import type { Project } from "@entities/entity-types";
import type { DtoOfProject } from "@shared/api/generated/client_lib/features/projects/interface/dto";

import { ENTITY_KEY } from "@entities/entity-key";

const isProject = (value: unknown): value is Project => {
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

  if (!("kind" in value)) {
    return false;
  }

  return value.kind === ENTITY_KEY.PROJECT;
};

const adapterOfProject = {
  fromDto: (dto: DtoOfProject): Project => ({ ...dto, kind: ENTITY_KEY.PROJECT }),
};

export { adapterOfProject, isProject };
