import { mutationOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import { apiOfPrototype } from "@/features/prototypes/api/prototype.api";
import { keysOfPrototype } from "@/features/prototypes/api/prototype.queries";

const mutationsOfPrototype = {
  create: () =>
    mutationOptions({
      mutationFn: apiOfPrototype.create,
      mutationKey: ["prototypes", "create"],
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

export { mutationsOfPrototype, useCreateMutationOfPrototype };
