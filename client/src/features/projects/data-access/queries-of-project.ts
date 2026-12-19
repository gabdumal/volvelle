import { queryOptions } from "@tanstack/react-query";

import type { ResponseOfProjectDetails } from "@/shared/api/generated/projects/commands";

import { apiOfProject } from "@/features/projects/data-access/api-of-project";

const keysOfProject = {
  all: ["projects"] as const,
  detail: (id: ResponseOfProjectDetails["id"]) => ["projects", "detail", id] as const,
  list: () => ["projects", "list"] as const,
};

const queriesOfProject = {
  detail: (id: ResponseOfProjectDetails["id"]) =>
    queryOptions({
      queryFn: async () => await apiOfProject.get(id),
      queryKey: keysOfProject.detail(id),
    }),
  list: () =>
    queryOptions({
      queryFn: async () => await apiOfProject.list(),
      queryKey: keysOfProject.list(),
    }),
};

export { keysOfProject, queriesOfProject };
