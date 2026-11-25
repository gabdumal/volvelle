import { mutationOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { apiOfProject } from "@/features/projects/api/project.api";
import { keysOfProject, queriesOfProject } from "@/features/projects/api/project.queries";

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

const useDeleteMutationOfProject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfProject.delete(),
    onSuccess: async (_data, idOfProject: DtoOfProject["id"]) => {
      queryClient.removeQueries({
        exact: true,
        queryKey: queriesOfProject.detail(idOfProject).queryKey,
      });
      await queryClient.invalidateQueries({ queryKey: keysOfProject.list() });
    },
  });
};

export { mutationsOfProject, useDeleteMutationOfProject };
