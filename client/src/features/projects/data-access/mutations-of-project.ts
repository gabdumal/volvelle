import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { ResponseOfProjectDetails } from "@/shared/api/generated/projects/commands";

import { apiOfProject } from "@/features/projects/data-access/api-of-project";
import {
  keysOfProject,
  queriesOfProject,
} from "@/features/projects/data-access/queries-of-project";
import { keysOfPrototype } from "@/features/prototypes/data-access/queries-of-prototype";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { keysOfVariant } from "@/features/variants/data-access/queries-of-variant";

const useCreateMutationOfProject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfProject.create,
    mutationKey: ["projects", "create"],
    onSuccess: async (project) => {
      queryClient.setQueryData(queriesOfProject.detail(project.id).queryKey, project);
      await queryClient.invalidateQueries({ queryKey: keysOfProject.list() });
    },
  });
};

const useUpdateMutationOfProject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfProject.update,
    mutationKey: ["projects", "update"],
    onSuccess: async (project) => {
      queryClient.setQueryData(queriesOfProject.detail(project.id).queryKey, project);
      await queryClient.invalidateQueries({ queryKey: keysOfProject.list() });
    },
  });
};

const useDeleteMutationOfProject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfProject.delete,
    mutationKey: ["projects", "delete"],
    onSuccess: async (_data, idOfProject: ResponseOfProjectDetails["id"]) => {
      queryClient.removeQueries({
        exact: true,
        queryKey: queriesOfProject.detail(idOfProject).queryKey,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keysOfProject.list() }),
        queryClient.invalidateQueries({ queryKey: keysOfPrototype.all }),
        queryClient.invalidateQueries({ queryKey: keysOfVariant.all }),
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.all }),
      ]);
    },
  });
};

export { useCreateMutationOfProject, useDeleteMutationOfProject, useUpdateMutationOfProject };
