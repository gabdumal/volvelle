import { queryOptions } from "@tanstack/react-query";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { apiOfProject } from "@/features/projects/api/project.api";
import { waitForDevelopmentQueryState } from "@/shared/query/development-query-state";

const keysOfProject = {
  all: ["projects"] as const,
  detail: (id: DtoOfProject["id"]) => ["projects", "detail", id] as const,
  list: () => ["projects", "list"] as const,
};

const queriesOfProject = {
  detail: (id: DtoOfProject["id"]) =>
    queryOptions({
      queryFn: async () => {
        await waitForDevelopmentQueryState("projects:detail");
        return await apiOfProject.get(id);
      },
      queryKey: keysOfProject.detail(id),
    }),
  list: () =>
    queryOptions({
      queryFn: async () => {
        await waitForDevelopmentQueryState("projects:list");
        return await apiOfProject.list();
      },
      queryKey: keysOfProject.list(),
    }),
};

export { keysOfProject, queriesOfProject };
