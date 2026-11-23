import type { ENTITY_KEY } from "@/entities/entity-key";
import type { DtoOfProject } from "@/shared/api/generated/client_lib/features/projects/interface/dto";
import type {
  DtoOfPrototype,
  DtoOfPrototypeSummary,
} from "@/shared/api/generated/client_lib/features/prototypes/interface/dto";

type Project = DtoOfProject & { readonly kind: typeof ENTITY_KEY.PROJECT };

type Prototype = DtoOfPrototype & { readonly kind: typeof ENTITY_KEY.PROTOTYPE };

type PrototypeSummary = DtoOfPrototypeSummary & {
  readonly kind: typeof ENTITY_KEY.PROTOTYPE;
};

export type { Project, Prototype, PrototypeSummary };
