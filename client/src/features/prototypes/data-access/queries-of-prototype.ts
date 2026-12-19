import { queryOptions } from "@tanstack/react-query";

import type { ResponseOfPrototypeDetails } from "@/shared/api/generated/prototypes/commands";

import { apiOfPrototype } from "@/features/prototypes/data-access/api-of-prototype";

const keysOfPrototype = {
  all: ["prototypes"] as const,
  detail: (
    idOfProject: ResponseOfPrototypeDetails["idOfProject"],
    idOfPrototype: ResponseOfPrototypeDetails["id"],
  ) => ["prototypes", "detail", idOfProject, idOfPrototype] as const,
  list: (idOfProject: ResponseOfPrototypeDetails["idOfProject"]) =>
    ["prototypes", "list", idOfProject] as const,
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
