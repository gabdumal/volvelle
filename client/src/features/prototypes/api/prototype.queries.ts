import { queryOptions } from "@tanstack/react-query";

import { ENTITY_KEY } from "@/entities/entity-key";
import { apiOfPrototype } from "@/features/prototypes/api/prototype.api";

const keysOfPrototype = {
  all: [ENTITY_KEY.PROTOTYPE] as const,
  byProject: (idOfProject: string) =>
    [ENTITY_KEY.PROTOTYPE, ENTITY_KEY.PROJECT, idOfProject] as const,
  detail: (idOfProject: string, idOfPrototype: string) =>
    [ENTITY_KEY.PROTOTYPE, ENTITY_KEY.PROJECT, idOfProject, "detail", idOfPrototype] as const,
  list: (idOfProject: string) =>
    [ENTITY_KEY.PROTOTYPE, ENTITY_KEY.PROJECT, idOfProject, "list"] as const,
};

const queriesOfPrototype = {
  detail: (idOfProject: string, idOfPrototype: string) =>
    queryOptions({
      queryFn: async () => await apiOfPrototype.get(idOfProject, idOfPrototype),
      queryKey: keysOfPrototype.detail(idOfProject, idOfPrototype),
    }),
  list: (idOfProject: string) =>
    queryOptions({
      queryFn: async () => await apiOfPrototype.list(idOfProject),
      queryKey: keysOfPrototype.list(idOfProject),
    }),
};

export { keysOfPrototype, queriesOfPrototype };
