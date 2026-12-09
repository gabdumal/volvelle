import { mutationOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import type {
  RequestToUpdatePrototype,
  ResponseOfPrototypeDetails,
} from "@/shared/api/generated/prototypes/commands";

import { apiOfPrototype } from "@/features/prototypes/data-access/api-of-prototype";
import {
  keysOfPrototype,
  queriesOfPrototype,
} from "@/features/prototypes/data-access/queries-of-prototype";
import { mutationFunctionWithDevelopmentState } from "@/shared/mutation/mutation-function-with-development-state";
import {
  invalidateEntityInQueryCache,
  removeEntityFromQueryCache,
} from "@/shared/query/operations-of-query-cache";

interface RequestOfDeletePrototype {
  idOfProject: ResponseOfPrototypeDetails["idOfProject"];
  idOfPrototype: ResponseOfPrototypeDetails["id"];
}

const mutationsOfPrototype = {
  create: () =>
    mutationOptions({
      mutationFn: mutationFunctionWithDevelopmentState("prototypes:create", apiOfPrototype.create),
      mutationKey: ["prototypes", "create"],
    }),
  delete: () =>
    mutationOptions({
      mutationFn: async ({ idOfProject, idOfPrototype }: RequestOfDeletePrototype) =>
        await apiOfPrototype.delete(idOfProject, idOfPrototype),
      mutationKey: ["prototypes", "delete"],
    }),
  update: () =>
    mutationOptions({
      mutationFn: mutationFunctionWithDevelopmentState(
        "prototypes:update",
        async (request: RequestToUpdatePrototype) => await apiOfPrototype.update(request),
      ),
      mutationKey: ["prototypes", "update"],
    }),
};

const useCreateMutationOfPrototype = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfPrototype.create(),
    onSuccess: async (prototype) => {
      await queryClient.invalidateQueries({
        queryKey: keysOfPrototype.list(prototype.idOfProject),
      });
    },
  });
};

const useUpdateMutationOfPrototype = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfPrototype.update(),
    onSuccess: async (prototype) => {
      await invalidateEntityInQueryCache({
        keyOfDetailQuery: queriesOfPrototype.detail(prototype.idOfProject, prototype.id).queryKey,
        keyOfListQuery: keysOfPrototype.list(prototype.idOfProject),
        queryClient,
      });
    },
  });
};

const useDeleteMutationOfPrototype = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfPrototype.delete(),
    onSuccess: async (_data, { idOfProject, idOfPrototype }) => {
      await removeEntityFromQueryCache({
        keyOfDetailQuery: queriesOfPrototype.detail(idOfProject, idOfPrototype).queryKey,
        keyOfListQuery: keysOfPrototype.list(idOfProject),
        queryClient,
      });
    },
  });
};

export { useCreateMutationOfPrototype, useDeleteMutationOfPrototype, useUpdateMutationOfPrototype };
