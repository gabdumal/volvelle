import { useQuery } from "@tanstack/react-query";

import { projectKeys } from "@/features/projects/api/project-query-keys";
import { projectsApi } from "@/features/projects/api/projects";
import { definitionsOfProjectDomain } from "@/features/projects/lib/domain-definitions";

const useProjectsQuery = () =>
  useQuery({
    queryFn: projectsApi.list,
    queryKey: projectKeys.list(),
  });

const useProjectQuery = (projectId: null | string | undefined) =>
  useQuery({
    enabled: projectId !== null && typeof projectId !== "undefined",
    queryFn: () => {
      if (projectId === null || typeof projectId === "undefined") {
        throw new Error(
          `A ${definitionsOfProjectDomain.entityNameInSingular} identifier is required.`,
        );
      }

      return projectsApi.get(projectId);
    },
    queryKey: projectKeys.detail(projectId ?? ""),
  });

export { useProjectQuery, useProjectsQuery };
