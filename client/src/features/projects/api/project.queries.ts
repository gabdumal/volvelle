import { queryOptions } from "@tanstack/react-query";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { apiOfProject } from "@/features/projects/api/project.api";
import { withDevelopmentQueryState } from "@/shared/lib/development/query-state";

const keysOfProject = {
  all: ["projects"] as const,
  detail: (id: DtoOfProject["id"]) => ["projects", "detail", id] as const,
  list: () => ["projects", "list"] as const,
};

const queriesOfProject = {
  detail: (id: DtoOfProject["id"]) =>
    queryOptions({
      queryFn: async () => await apiOfProject.get(id),
      queryKey: keysOfProject.detail(id),
    }),
  list: () =>
    queryOptions({
      queryFn: async () =>
        await withDevelopmentQueryState({
          id: "projects:list",
          queryFn: apiOfProject.list,
        }),
      queryKey: keysOfProject.list(),
    }),
};

export { keysOfProject, queriesOfProject };
