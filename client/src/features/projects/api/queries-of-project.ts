import { useQuery } from "@tanstack/react-query";

import { emptyText } from "@/lib/definitions";

import { apiOfProject } from "../api/api-of-project";
import { queryKeysOfProject } from "../api/query-keys-of-project";
import { presentationOfProject } from "../presentation/presentation-of-project";

const useListQueryOfProject = () =>
  useQuery({
    queryFn: apiOfProject.list,
    queryKey: queryKeysOfProject.list(),
  });

const useGetQueryOfProject = (idOfProject: null | string | undefined) =>
  useQuery({
    enabled: typeof idOfProject === "string" && idOfProject.length > emptyText,
    queryFn: () => {
      if (typeof idOfProject !== "string" || idOfProject.length === emptyText) {
        throw new Error(
          `A ${presentationOfProject.entity.name.singular} identifier is required.`,
        );
      }

      return apiOfProject.get(idOfProject);
    },
    queryKey: queryKeysOfProject.detail(idOfProject ?? ""),
  });

export { useGetQueryOfProject, useListQueryOfProject };
