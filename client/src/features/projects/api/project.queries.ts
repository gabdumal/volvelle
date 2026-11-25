import { queryOptions } from "@tanstack/react-query";

import { apiOfProject } from "@/features/projects/api/project.api";
import { withDevelopmentQueryState } from "@/shared/lib/development/query-state";

const keysOfProject = {
  all: ["projects"] as const,
  list: () => ["projects", "list"] as const,
};

const queriesOfProject = {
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
