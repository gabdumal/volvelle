import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";

import { apiOfPrototype } from "./api-of-prototype";

const queryRootOfPrototype = ["prototypes"] as const;

const keysOfPrototype = {
  all: queryRootOfPrototype,
  byProject: (idOfProject: string) =>
    [...queryRootOfPrototype, "project", idOfProject] as const,
  detail: (idOfProject: string, idOfPrototype: string) =>
    [
      ...queryRootOfPrototype,
      "project",
      idOfProject,
      "detail",
      idOfPrototype,
    ] as const,
  list: (idOfProject: string) =>
    [...queryRootOfPrototype, "project", idOfProject, "list"] as const,
};

const queriesOfPrototype = {
  detail: (idOfProject: string, idOfPrototype: string) =>
    queryOptions({
      queryFn: async () => apiOfPrototype.get(idOfPrototype),
      queryKey: keysOfPrototype.detail(idOfProject, idOfPrototype),
    }),
  list: (idOfProject: string) =>
    queryOptions({
      queryFn: async () => apiOfPrototype.list(idOfProject),
      queryKey: keysOfPrototype.list(idOfProject),
    }),
};

const useListQueryOfPrototype = (idOfProject: string) =>
  useSuspenseQuery(queriesOfPrototype.list(idOfProject));

const useDetailQueryOfPrototype = (
  idOfProject: string,
  idOfPrototype: string,
) => useSuspenseQuery(queriesOfPrototype.detail(idOfProject, idOfPrototype));

export {
  keysOfPrototype,
  queriesOfPrototype,
  useDetailQueryOfPrototype,
  useListQueryOfPrototype,
};
