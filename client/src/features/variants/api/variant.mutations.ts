import { mutationOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import type {
  UpdateRequestOfVariantActivation,
  UpdateRequestOfVariantAnnotations,
} from "@/shared/api/generated/variants/commands";

import { apiOfVariant } from "@/features/variants/api/variant.api";
import { keysOfVariant, queriesOfVariant } from "@/features/variants/api/variant.queries";

const mutationsOfVariant = {
  updateActivation: () =>
    mutationOptions({
      mutationFn: async (request: UpdateRequestOfVariantActivation) =>
        await apiOfVariant.updateActivation(request),
      mutationKey: ["variants", "update-activation"],
    }),
  updateAnnotations: () =>
    mutationOptions({
      mutationFn: async (request: UpdateRequestOfVariantAnnotations) =>
        await apiOfVariant.updateAnnotations(request),
      mutationKey: ["variants", "update-annotations"],
    }),
};

const useUpdateActivationMutationOfVariant = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfVariant.updateActivation(),
    onSuccess: async (catalogue) => {
      queryClient.setQueryData(
        queriesOfVariant.catalogue(catalogue.idOfPrototype).queryKey,
        catalogue,
      );
      await queryClient.invalidateQueries({
        queryKey: keysOfVariant.catalogue(catalogue.idOfPrototype),
      });
    },
  });
};

const useUpdateAnnotationsMutationOfVariant = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfVariant.updateAnnotations(),
    onSuccess: async (variant) => {
      await queryClient.invalidateQueries({
        queryKey: keysOfVariant.catalogue(variant.idOfPrototype),
      });
    },
  });
};

export {
  mutationsOfVariant,
  useUpdateActivationMutationOfVariant,
  useUpdateAnnotationsMutationOfVariant,
};
