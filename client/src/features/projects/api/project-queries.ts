import { useQuery } from "@tanstack/react-query";

import { projectKeys } from "@/features/projects/api/project-query-keys";
import { projectsApi } from "@/features/projects/api/projects";
import { definitionsOfProject } from "@/features/projects/lib/definitions";
import { emptyText } from "@/lib/definitions";

const useProjectsQuery = () =>
  useQuery({
    queryFn: projectsApi.list,
    queryKey: projectKeys.list(),
  });

const useProjectQuery = (projectId: null | string | undefined) =>
  useQuery({
    enabled: typeof projectId === "string" && projectId.length > emptyText,
    queryFn: () => {
      if (typeof projectId !== "string" || projectId.length === emptyText) {
        throw new Error(
          `A ${definitionsOfProject.entity.name.singular} identifier is required.`,
        );
      }

      return projectsApi.get(projectId);
    },
    queryKey: projectKeys.detail(projectId ?? ""),
  });

export { useProjectQuery, useProjectsQuery };
