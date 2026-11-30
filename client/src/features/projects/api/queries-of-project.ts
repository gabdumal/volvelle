import { queryOptions } from "@tanstack/react-query";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { apiOfProject } from "@/features/projects/api/api-of-project";
import { waitForStateOfDevelopmentQuery } from "@/shared/query/state-of-development-query";

const keysOfProject = {
  all: ["projects"] as const,
  detail: (id: DtoOfProject["id"]) => ["projects", "detail", id] as const,
  list: () => ["projects", "list"] as const,
};

const queriesOfProject = {
  detail: (id: DtoOfProject["id"]) =>
    queryOptions({
      queryFn: async () => {
        await waitForStateOfDevelopmentQuery("projects:detail");
        return await apiOfProject.get(id);
      },
      queryKey: keysOfProject.detail(id),
    }),
  list: () =>
    queryOptions({
      queryFn: async () => {
        await waitForStateOfDevelopmentQuery("projects:list");
        return await apiOfProject.list();
      },
      queryKey: keysOfProject.list(),
    }),
};

export { keysOfProject, queriesOfProject };
