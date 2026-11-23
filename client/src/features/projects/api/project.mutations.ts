import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { apiOfProject } from "@/features/projects/api/project.api";
import { keysOfProject, queriesOfProject } from "@/features/projects/api/project.queries";
import { keysOfPrototype } from "@/features/prototypes/api/prototype.queries";

const useCreateMutationOfProject = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: apiOfProject.create,
    mutationKey: [...keysOfProject.all, "create"],
    onSuccess: async (project) => {
      queryClient.setQueryData(queriesOfProject.detail(project.id).queryKey, project);
      await queryClient.invalidateQueries({ queryKey: keysOfProject.list() });
    },
  });
};

const useUpdateMutationOfProject = () => {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: apiOfProject.update,
    mutationKey: [...keysOfProject.all, "update"],
    onSuccess: async (project) => {
      queryClient.setQueryData(queriesOfProject.detail(project.id).queryKey, project);
      await queryClient.invalidateQueries({ queryKey: keysOfProject.list() });
      await router.invalidate();
    },
  });
};

const useDeleteMutationOfProject = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: apiOfProject.delete,
    mutationKey: [...keysOfProject.all, "delete"],
    onSuccess: async (_data, idOfProject) => {
      queryClient.removeQueries({
        exact: true,
        queryKey: queriesOfProject.detail(idOfProject).queryKey,
      });
      queryClient.removeQueries({ queryKey: keysOfPrototype.byProject(idOfProject) });
      await queryClient.invalidateQueries({ queryKey: keysOfProject.list() });
    },
  });
};

export { useCreateMutationOfProject, useUpdateMutationOfProject, useDeleteMutationOfProject };
