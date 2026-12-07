import type { ResponseOfProjectDetails } from "@/shared/api/generated/projects/commands";

import { apiOfProject } from "@/features/projects/data-access/api-of-project";
import { createEntityQueries } from "@/shared/query/create-entity-queries";

const keysOfProject = {
  all: ["projects"] as const,
  detail: (id: ResponseOfProjectDetails["id"]) => ["projects", "detail", id] as const,
  list: () => ["projects", "list"] as const,
};

const queriesOfProject = createEntityQueries({
  getDetail: apiOfProject.get,
  getDetailQueryKey: keysOfProject.detail,
  getList: apiOfProject.list,
  getListQueryKey: keysOfProject.list,
  idOfDetailQuery: "projects:detail",
  idOfListQuery: "projects:list",
});

export { keysOfProject, queriesOfProject };
