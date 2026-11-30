import { queryOptions } from "@tanstack/react-query";

import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { apiOfPrototype } from "@/features/prototypes/api/api-of-prototype";
import { waitForStateOfDevelopmentQuery } from "@/shared/query/state-of-development-query";

const keysOfPrototype = {
  all: ["prototypes"] as const,
  detail: (idOfProject: DtoOfPrototype["idOfProject"], idOfPrototype: DtoOfPrototype["id"]) =>
    ["prototypes", "detail", idOfProject, idOfPrototype] as const,
  list: (idOfProject: DtoOfPrototype["idOfProject"]) =>
    ["prototypes", "list", idOfProject] as const,
};

const queriesOfPrototype = {
  detail: (idOfProject: DtoOfPrototype["idOfProject"], idOfPrototype: DtoOfPrototype["id"]) =>
    queryOptions({
      queryFn: async () => {
        await waitForStateOfDevelopmentQuery("prototypes:detail");
        return await apiOfPrototype.get(idOfProject, idOfPrototype);
      },
      queryKey: keysOfPrototype.detail(idOfProject, idOfPrototype),
    }),
  list: (idOfProject: DtoOfPrototype["idOfProject"]) =>
    queryOptions({
      queryFn: async () => {
        await waitForStateOfDevelopmentQuery("prototypes:list");
        return await apiOfPrototype.list(idOfProject);
      },
      queryKey: keysOfPrototype.list(idOfProject),
    }),
};

export { keysOfPrototype, queriesOfPrototype };
