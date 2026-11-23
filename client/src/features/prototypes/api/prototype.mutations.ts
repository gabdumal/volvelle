import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { apiOfPrototype } from "@/features/prototypes/api/prototype.api";
import { keysOfPrototype, queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";

const useCreateMutationOfPrototype = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: apiOfPrototype.create,
    mutationKey: [...keysOfPrototype.all, "create"],
    onSuccess: async (prototype) => {
      queryClient.setQueryData(
        queriesOfPrototype.detail(prototype.idOfProject, prototype.id).queryKey,
        prototype,
      );
      await queryClient.invalidateQueries({
        queryKey: keysOfPrototype.list(prototype.idOfProject),
      });
    },
  });
};

const useUpdateMutationOfPrototype = () => {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: apiOfPrototype.update,
    mutationKey: [...keysOfPrototype.all, "update"],
    onSuccess: async (prototype) => {
      queryClient.setQueryData(
        queriesOfPrototype.detail(prototype.idOfProject, prototype.id).queryKey,
        prototype,
      );
      await queryClient.invalidateQueries({
        queryKey: keysOfPrototype.list(prototype.idOfProject),
      });
      await router.invalidate();
    },
  });
};

const useDeleteMutationOfPrototype = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ idOfPrototype }: { idOfProject: string; idOfPrototype: string }) => {
      await apiOfPrototype.delete(idOfPrototype);
    },
    mutationKey: [...keysOfPrototype.all, "delete"],
    onSuccess: async (_data, variables) => {
      queryClient.removeQueries({
        exact: true,
        queryKey: queriesOfPrototype.detail(variables.idOfProject, variables.idOfPrototype)
          .queryKey,
      });
      await queryClient.invalidateQueries({
        queryKey: keysOfPrototype.list(variables.idOfProject),
      });
    },
  });
};

export { useCreateMutationOfPrototype, useUpdateMutationOfPrototype, useDeleteMutationOfPrototype };
