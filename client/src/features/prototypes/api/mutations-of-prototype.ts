import {
  type QueryClient,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import type { DtoOfPrototype } from "@/shared/api/tauri";

import { apiOfPrototype } from "./api-of-prototype";
import { queryKeysOfPrototype } from "./query-keys-of-prototype";

const synchronizeQueriesOfPrototype = async (
  queryClient: QueryClient,
  prototype: DtoOfPrototype,
) => {
  queryClient.setQueryData(
    queryKeysOfPrototype.detail(prototype.id),
    prototype,
  );

  await queryClient.invalidateQueries({
    queryKey: queryKeysOfPrototype.list(prototype.idOfProject),
  });
};

const useCreateMutationOfPrototype = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfPrototype.create,
    mutationKey: [...queryKeysOfPrototype.all, "create"],
    onSuccess: (prototype) =>
      synchronizeQueriesOfPrototype(queryClient, prototype),
  });
};

const useUpdateMutationOfPrototype = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfPrototype.update,
    mutationKey: [...queryKeysOfPrototype.all, "update"],
    onSuccess: (prototype) =>
      synchronizeQueriesOfPrototype(queryClient, prototype),
  });
};

interface VariablesOfDeletePrototype {
  idOfProject: string;
  idOfPrototype: string;
}

const useDeleteMutationOfPrototype = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ idOfPrototype }: VariablesOfDeletePrototype) =>
      apiOfPrototype.delete(idOfPrototype),
    mutationKey: [...queryKeysOfPrototype.all, "delete"],
    onSuccess: async (_data, { idOfProject, idOfPrototype }) => {
      queryClient.removeQueries({
        exact: true,
        queryKey: queryKeysOfPrototype.detail(idOfPrototype),
      });

      await queryClient.invalidateQueries({
        queryKey: queryKeysOfPrototype.list(idOfProject),
      });
    },
  });
};

export {
  useCreateMutationOfPrototype,
  useDeleteMutationOfPrototype,
  useUpdateMutationOfPrototype,
};
