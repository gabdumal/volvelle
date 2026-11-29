import { queryOptions } from "@tanstack/react-query";

import type { DtoOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { apiOfPrototype } from "@/features/prototypes/api/prototype.api";
import { waitForDevelopmentQueryState } from "@/shared/query/development-query-state";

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
        await waitForDevelopmentQueryState("prototypes:detail");
        return await apiOfPrototype.get(idOfProject, idOfPrototype);
      },
      queryKey: keysOfPrototype.detail(idOfProject, idOfPrototype),
    }),
  list: (idOfProject: DtoOfPrototype["idOfProject"]) =>
    queryOptions({
      queryFn: async () => {
        await waitForDevelopmentQueryState("prototypes:list");
        return await apiOfPrototype.list(idOfProject);
      },
      queryKey: keysOfPrototype.list(idOfProject),
    }),
};

export { keysOfPrototype, queriesOfPrototype };
