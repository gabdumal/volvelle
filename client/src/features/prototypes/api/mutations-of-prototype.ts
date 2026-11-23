import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";

import type { DtoOfPrototype } from "@/shared/api/tauri";

import { apiOfPrototype } from "./api-of-prototype";
import { keysOfPrototype, queriesOfPrototype } from "./queries-of-prototype";

const synchronizeQueriesOfPrototype = async (
  queryClient: QueryClient,
  prototype: DtoOfPrototype,
) => {
  queryClient.setQueryData(
    queriesOfPrototype.detail(prototype.idOfProject, prototype.id).queryKey,
    prototype,
  );

  await queryClient.invalidateQueries({
    queryKey: queriesOfPrototype.list(prototype.idOfProject).queryKey,
  });
};

const useCreateMutationOfPrototype = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfPrototype.create,
    mutationKey: [...keysOfPrototype.all, "create"],
    onSuccess: async (prototype) => {
      await synchronizeQueriesOfPrototype(queryClient, prototype);
    },
  });
};

const useUpdateMutationOfPrototype = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfPrototype.update,
    mutationKey: [...keysOfPrototype.all, "update"],
    onSuccess: async (prototype) => {
      await synchronizeQueriesOfPrototype(queryClient, prototype);
    },
  });
};

interface VariablesOfDeletePrototype {
  idOfProject: string;
  idOfPrototype: string;
}

const useDeleteMutationOfPrototype = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ idOfPrototype }: VariablesOfDeletePrototype) => {
      await apiOfPrototype.delete(idOfPrototype);
    },
    mutationKey: [...keysOfPrototype.all, "delete"],
    onSuccess: async (_data, { idOfProject, idOfPrototype }) => {
      queryClient.removeQueries({
        exact: true,
        queryKey: queriesOfPrototype.detail(idOfProject, idOfPrototype).queryKey,
      });

      await queryClient.invalidateQueries({
        queryKey: queriesOfPrototype.list(idOfProject).queryKey,
      });
    },
  });
};

export { useCreateMutationOfPrototype, useDeleteMutationOfPrototype, useUpdateMutationOfPrototype };
