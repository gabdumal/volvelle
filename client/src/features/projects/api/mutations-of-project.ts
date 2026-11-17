import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import type { DtoOfProject } from "@/shared/api/tauri";

import { queryKeysOfPrototype } from "@/features/prototypes/api/query-keys-of-prototype";

import { apiOfProject } from "../api/api-of-project";
import { queryKeysOfProject } from "../api/query-keys-of-project";

const synchronizeQueriesOfProject = async (
  queryClient: QueryClient,
  project: DtoOfProject,
) => {
  queryClient.setQueryData(queryKeysOfProject.detail(project.id), project);

  await queryClient.invalidateQueries({
    queryKey: queryKeysOfProject.list(),
  });
};

const useCreateMutationOfProject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfProject.create,
    mutationKey: [...queryKeysOfProject.all, "create"],
    onSuccess: (project) => synchronizeQueriesOfProject(queryClient, project),
  });
};

const useUpdateMutationOfProject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfProject.update,
    mutationKey: [...queryKeysOfProject.all, "update"],
    onSuccess: (project) => synchronizeQueriesOfProject(queryClient, project),
  });
};

const useDeleteMutationOfProject = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfProject.delete,
    mutationKey: [...queryKeysOfProject.all, "delete"],
    onSuccess: async (_data, idOfProject) => {
      queryClient.removeQueries({
        exact: true,
        queryKey: queryKeysOfProject.detail(idOfProject),
      });

      queryClient.removeQueries({
        queryKey: queryKeysOfPrototype.all,
      });

      await queryClient.invalidateQueries({
        queryKey: queryKeysOfProject.list(),
      });
    },
  });
};

export {
  useCreateMutationOfProject,
  useDeleteMutationOfProject,
  useUpdateMutationOfProject,
};
