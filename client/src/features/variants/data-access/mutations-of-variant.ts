import { useMutation, useQueryClient } from "@tanstack/react-query";

import type {
  RequestToCreateVariant_Deserialize as RequestToCreateVariantDeserialize,
  RequestToUpdateVariantActivations,
  RequestToUpdateVariantAnnotations_Deserialize,
} from "@/shared/api/generated/variants/commands";

import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { apiOfVariant } from "@/features/variants/data-access/api-of-variant";
import { keysOfVariant } from "@/features/variants/data-access/queries-of-variant";

type RequestToUpdateVariantAnnotationsDeserialize = RequestToUpdateVariantAnnotations_Deserialize;

interface RequestOfDeleteVariant {
  idOfPrototype: string;
  idOfVariant: string;
}

const useCreateVariantMutationOfVariant = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (request: RequestToCreateVariantDeserialize) =>
      await apiOfVariant.create(request),
    mutationKey: ["variants", "create"],
    onSuccess: async ({ variant }) => {
      queryClient.setQueryData(keysOfVariant.detail(variant.idOfPrototype, variant.id), variant);
      await queryClient.invalidateQueries({ queryKey: keysOfVariant.list(variant.idOfPrototype) });
    },
  });
};

const useDeleteMutationOfVariant = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ idOfPrototype, idOfVariant }: RequestOfDeleteVariant) =>
      await apiOfVariant.delete(idOfPrototype, idOfVariant),
    mutationKey: ["variants", "delete"],
    onSuccess: async (_data, { idOfPrototype, idOfVariant }) => {
      queryClient.removeQueries({
        queryKey: keysOfVariant.detail(idOfPrototype, idOfVariant),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keysOfVariant.list(idOfPrototype) }),
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.all }),
      ]);
    },
  });
};

const useUpdateActivationMutationOfVariant = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (request: RequestToUpdateVariantActivations) =>
      await apiOfVariant.updateActivation(request),
    mutationKey: ["variants", "update-activation"],
    onSuccess: async (_data, request) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keysOfVariant.list(request.idOfPrototype) }),
        ...request.updates.map(async ({ idOfVariant }) => {
          await queryClient.invalidateQueries({
            queryKey: keysOfVariant.detail(request.idOfPrototype, idOfVariant),
          });
        }),
      ]);
    },
  });
};

const useUpdateAnnotationsMutationOfVariant = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (request: RequestToUpdateVariantAnnotationsDeserialize) =>
      await apiOfVariant.updateAnnotations(request),
    mutationKey: ["variants", "update-annotations"],
    onSuccess: async (variant) => {
      queryClient.setQueryData(keysOfVariant.detail(variant.idOfPrototype, variant.id), variant);
      await queryClient.invalidateQueries({ queryKey: keysOfVariant.list(variant.idOfPrototype) });
    },
  });
};

export {
  useCreateVariantMutationOfVariant,
  useDeleteMutationOfVariant,
  useUpdateActivationMutationOfVariant,
  useUpdateAnnotationsMutationOfVariant,
};
