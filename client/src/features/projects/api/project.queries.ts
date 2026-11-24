import { queryOptions } from "@tanstack/react-query";

import { apiOfProject } from "@/features/projects/api/project.api";

const keysOfProject = {
  all: ["projects"] as const,
  list: () => ["projects", "list"] as const,
};

const queriesOfProject = {
  list: () =>
    queryOptions({
      queryFn: apiOfProject.list,
      queryKey: keysOfProject.list(),
    }),
};

export { keysOfProject, queriesOfProject };
