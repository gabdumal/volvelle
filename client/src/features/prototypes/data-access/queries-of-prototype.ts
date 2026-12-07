import type { ResponseOfPrototypeDetails } from "@/shared/api/generated/prototypes/commands";

import { apiOfPrototype } from "@/features/prototypes/data-access/api-of-prototype";
import { createEntityQueries } from "@/shared/query/create-entity-queries";

const keysOfPrototype = {
  all: ["prototypes"] as const,
  detail: (
    idOfProject: ResponseOfPrototypeDetails["idOfProject"],
    idOfPrototype: ResponseOfPrototypeDetails["id"],
  ) => ["prototypes", "detail", idOfProject, idOfPrototype] as const,
  list: (idOfProject: ResponseOfPrototypeDetails["idOfProject"]) =>
    ["prototypes", "list", idOfProject] as const,
};

const queriesOfPrototype = createEntityQueries({
  getDetail: apiOfPrototype.get,
  getDetailQueryKey: keysOfPrototype.detail,
  getList: apiOfPrototype.list,
  getListQueryKey: keysOfPrototype.list,
  idOfDetailQuery: "prototypes:detail",
  idOfListQuery: "prototypes:list",
});

export { keysOfPrototype, queriesOfPrototype };
