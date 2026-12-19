import { useMutation, useQueryClient } from "@tanstack/react-query";

import type {
  RequestToUpdatePrototype,
  ResponseOfPrototypeDetails,
} from "@/shared/api/generated/prototypes/commands";

import { apiOfPrototype } from "@/features/prototypes/data-access/api-of-prototype";
import {
  keysOfPrototype,
  queriesOfPrototype,
} from "@/features/prototypes/data-access/queries-of-prototype";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { keysOfVariant } from "@/features/variants/data-access/queries-of-variant";

interface RequestOfDeletePrototype {
  idOfProject: ResponseOfPrototypeDetails["idOfProject"];
  idOfPrototype: ResponseOfPrototypeDetails["id"];
}

const useCreateMutationOfPrototype = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: apiOfPrototype.create,
    mutationKey: ["prototypes", "create"],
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
    mutationFn: async (request: RequestToUpdatePrototype) => await apiOfPrototype.update(request),
    mutationKey: ["prototypes", "update"],
    onSuccess: async (prototype) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queriesOfPrototype.detail(prototype.idOfProject, prototype.id).queryKey,
        }),
        queryClient.invalidateQueries({ queryKey: keysOfPrototype.list(prototype.idOfProject) }),
      ]);
    },
  });
};

const useDeleteMutationOfPrototype = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ idOfProject, idOfPrototype }: RequestOfDeletePrototype) =>
      await apiOfPrototype.delete(idOfProject, idOfPrototype),
    mutationKey: ["prototypes", "delete"],
    onSuccess: async (_data, { idOfProject, idOfPrototype }) => {
      queryClient.removeQueries({
        exact: true,
        queryKey: queriesOfPrototype.detail(idOfProject, idOfPrototype).queryKey,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keysOfPrototype.list(idOfProject) }),
        queryClient.invalidateQueries({ queryKey: keysOfVariant.all }),
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.all }),
      ]);
    },
  });
};

export { useCreateMutationOfPrototype, useDeleteMutationOfPrototype, useUpdateMutationOfPrototype };
