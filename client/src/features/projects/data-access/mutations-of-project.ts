import { mutationOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import type { ResponseOfProjectDetails } from "@/shared/api/generated/projects/commands";

import { apiOfProject } from "@/features/projects/data-access/api-of-project";
import {
  keysOfProject,
  queriesOfProject,
} from "@/features/projects/data-access/queries-of-project";
import { mutationFunctionWithDevelopmentState } from "@/shared/mutation/mutation-function-with-development-state";
import {
  removeEntityFromQueryCache,
  synchronizeEntityInQueryCache,
} from "@/shared/query/operations-of-query-cache";

const mutationsOfProject = {
  create: () =>
    mutationOptions({
      mutationFn: mutationFunctionWithDevelopmentState("projects:create", apiOfProject.create),
      mutationKey: ["projects", "create"],
    }),
  delete: () =>
    mutationOptions({
      mutationFn: apiOfProject.delete,
      mutationKey: ["projects", "delete"],
    }),
  update: () =>
    mutationOptions({
      mutationFn: mutationFunctionWithDevelopmentState("projects:update", apiOfProject.update),
      mutationKey: ["projects", "update"],
    }),
};

const useCreateMutationOfProject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfProject.create(),
    onSuccess: async (project) => {
      await synchronizeEntityInQueryCache({
        entity: project,
        keyOfDetailQuery: queriesOfProject.detail(project.id).queryKey,
        keyOfListQuery: keysOfProject.list(),
        queryClient,
      });
    },
  });
};

const useUpdateMutationOfProject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfProject.update(),
    onSuccess: async (project) => {
      await synchronizeEntityInQueryCache({
        entity: project,
        keyOfDetailQuery: queriesOfProject.detail(project.id).queryKey,
        keyOfListQuery: keysOfProject.list(),
        queryClient,
      });
    },
  });
};

const useDeleteMutationOfProject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfProject.delete(),
    onSuccess: async (_data, idOfProject: ResponseOfProjectDetails["id"]) => {
      await removeEntityFromQueryCache({
        keyOfDetailQuery: queriesOfProject.detail(idOfProject).queryKey,
        keyOfListQuery: keysOfProject.list(),
        queryClient,
      });
    },
  });
};

export { useCreateMutationOfProject, useDeleteMutationOfProject, useUpdateMutationOfProject };
