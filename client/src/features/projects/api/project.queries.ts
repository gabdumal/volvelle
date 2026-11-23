import { queryOptions } from "@tanstack/react-query";

import { ENTITY_KEY } from "@/entities/entity-key";
import { apiOfProject } from "@/features/projects/api/project.api";

const keysOfProject = {
  all: [ENTITY_KEY.PROJECT] as const,
  detail: (idOfProject: string) => [ENTITY_KEY.PROJECT, "detail", idOfProject] as const,
  list: () => [ENTITY_KEY.PROJECT, "list"] as const,
};

const queriesOfProject = {
  detail: (idOfProject: string) =>
    queryOptions({
      queryFn: async () => await apiOfProject.get(idOfProject),
      queryKey: keysOfProject.detail(idOfProject),
    }),
  list: () => queryOptions({ queryFn: apiOfProject.list, queryKey: keysOfProject.list() }),
};

export { keysOfProject, queriesOfProject };
