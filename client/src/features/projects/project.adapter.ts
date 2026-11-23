import type { Project } from "@/entities/entity-types";
import type { DtoOfProject } from "@/shared/api/generated/client_lib/features/projects/interface/dto";

import { ENTITY_KEY } from "@/entities/entity-key";
import { isEntityOfDetails } from "@/entities/is-entity-of-details";

const isProject = (value: unknown): value is Project =>
  isEntityOfDetails(value, ENTITY_KEY.PROJECT);

const adapterOfProject = {
  fromDto: (dto: DtoOfProject): Project => ({ ...dto, kind: ENTITY_KEY.PROJECT }),
};

export { adapterOfProject, isProject };
