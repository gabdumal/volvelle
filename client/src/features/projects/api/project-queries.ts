import { useQuery } from "@tanstack/react-query";

import { projectKeys } from "@/features/projects/api/project-query-keys";
import { projectsApi } from "@/features/projects/api/projects";
import { presentationOfProject } from "@/features/projects/presentation/presentation";
import { emptyText } from "@/lib/definitions";

const useProjectsQuery = () =>
  useQuery({
    queryFn: projectsApi.list,
    queryKey: projectKeys.list(),
  });

const useProjectQuery = (idOfProject: null | string | undefined) =>
  useQuery({
    enabled: typeof idOfProject === "string" && idOfProject.length > emptyText,
    queryFn: () => {
      if (typeof idOfProject !== "string" || idOfProject.length === emptyText) {
        throw new Error(
          `A ${presentationOfProject.entity.name.singular} identifier is required.`,
        );
      }

      return projectsApi.get(idOfProject);
    },
    queryKey: projectKeys.detail(idOfProject ?? ""),
  });

export { useProjectQuery, useProjectsQuery };
