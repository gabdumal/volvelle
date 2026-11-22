import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";

import { apiOfProject } from "./api-of-project";

const queryRootOfProject = ["projects"] as const;

const keysOfProject = {
  all: queryRootOfProject,
  detail: (idOfProject: string) =>
    [...queryRootOfProject, "detail", idOfProject] as const,
  list: () => [...queryRootOfProject, "list"] as const,
};

const queriesOfProject = {
  detail: (idOfProject: string) =>
    queryOptions({
      queryFn: async () => apiOfProject.get(idOfProject),
      queryKey: keysOfProject.detail(idOfProject),
    }),
  list: () =>
    queryOptions({
      queryFn: apiOfProject.list,
      queryKey: keysOfProject.list(),
    }),
};

const useListQueryOfProject = () => useSuspenseQuery(queriesOfProject.list());

const useDetailQueryOfProject = (idOfProject: string) =>
  useSuspenseQuery(queriesOfProject.detail(idOfProject));

export {
  keysOfProject,
  queriesOfProject,
  useDetailQueryOfProject,
  useListQueryOfProject,
};
