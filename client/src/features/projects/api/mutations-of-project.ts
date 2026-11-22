import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import type { DtoOfProject } from "@/shared/api/tauri";

import { keysOfPrototype } from "@/features/prototypes/api/queries-of-prototype";

import { apiOfProject } from "./api-of-project";
import { keysOfProject, queriesOfProject } from "./queries-of-project";

const synchronizeQueriesOfProject = async (
  queryClient: QueryClient,
  project: DtoOfProject,
) => {
  queryClient.setQueryData(
    queriesOfProject.detail(project.id).queryKey,
    project,
  );

  await queryClient.invalidateQueries({
    queryKey: queriesOfProject.list().queryKey,
  });
};

const useCreateMutationOfProject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfProject.create,
    mutationKey: [...keysOfProject.all, "create"],
    onSuccess: async (project) =>
      synchronizeQueriesOfProject(queryClient, project),
  });
};

const useUpdateMutationOfProject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfProject.update,
    mutationKey: [...keysOfProject.all, "update"],
    onSuccess: async (project) =>
      synchronizeQueriesOfProject(queryClient, project),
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

      queryClient.removeQueries({
        queryKey: keysOfPrototype.byProject(idOfProject),
      });

      await queryClient.invalidateQueries({
        queryKey: queriesOfProject.list().queryKey,
      });
    },
  });
};

export {
  useCreateMutationOfProject,
  useDeleteMutationOfProject,
  useUpdateMutationOfProject,
};
