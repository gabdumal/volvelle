import { mutationOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { apiOfProject } from "@/features/projects/data-access/api-of-project";
import {
  keysOfProject,
  queriesOfProject,
} from "@/features/projects/data-access/queries-of-project";
import {
  removeEntityFromQueryCache,
  synchronizeEntityInQueryCache,
} from "@/shared/query/operations-of-query-cache";

const mutationsOfProject = {
  create: () =>
    mutationOptions({
      mutationFn: apiOfProject.create,
      mutationKey: ["projects", "create"],
    }),
  delete: () =>
    mutationOptions({
      mutationFn: apiOfProject.delete,
      mutationKey: ["projects", "delete"],
    }),
  update: () =>
    mutationOptions({
      mutationFn: apiOfProject.update,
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
    onSuccess: async (_data, idOfProject: DtoOfProject["id"]) => {
      await removeEntityFromQueryCache({
        keyOfDetailQuery: queriesOfProject.detail(idOfProject).queryKey,
        keyOfListQuery: keysOfProject.list(),
        queryClient,
      });
    },
  });
};

export {
  mutationsOfProject,
  useCreateMutationOfProject,
  useDeleteMutationOfProject,
  useUpdateMutationOfProject,
};
