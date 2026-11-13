import { useMutation, useQueryClient } from "@tanstack/react-query";

import { projectKeys } from "@/features/projects/api/project-query-keys";
import { projectsApi } from "@/features/projects/api/projects";

const useCreateProjectMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: projectsApi.create,
    mutationKey: [...projectKeys.all, "create"],
    onSuccess: async (project) => {
      queryClient.setQueryData(projectKeys.detail(project.id), project);

      await queryClient.invalidateQueries({
        queryKey: projectKeys.list(),
      });
    },
  });
};

const useUpdateProjectMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: projectsApi.update,
    mutationKey: [...projectKeys.all, "update"],
    onSuccess: async (project) => {
      queryClient.setQueryData(projectKeys.detail(project.id), project);

      await queryClient.invalidateQueries({
        queryKey: projectKeys.list(),
      });
    },
  });
};

const useDeleteProjectMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: projectsApi.delete,
    mutationKey: [...projectKeys.all, "delete"],
    onSuccess: async (_data, idOfProject) => {
      queryClient.removeQueries({
        exact: true,
        queryKey: projectKeys.detail(idOfProject),
      });

      await queryClient.invalidateQueries({
        queryKey: projectKeys.list(),
      });
    },
  });
};

export {
  useCreateProjectMutation,
  useDeleteProjectMutation,
  useUpdateProjectMutation,
};
