import { mutationOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import type {
  RequestToUpdateActivationOfVariants,
  RequestToUpdateAnnotationsOfVariant,
} from "@/shared/api/generated/variants/commands";

import { apiOfVariant } from "@/features/variants/api/api-of-variant";
import { keysOfVariant, queriesOfVariant } from "@/features/variants/api/queries-of-variant";

const mutationsOfVariant = {
  updateActivation: () =>
    mutationOptions({
      mutationFn: async (request: RequestToUpdateActivationOfVariants) =>
        await apiOfVariant.updateActivation(request),
      mutationKey: ["variants", "update-activation"],
    }),
  updateAnnotations: () =>
    mutationOptions({
      mutationFn: async (request: RequestToUpdateAnnotationsOfVariant) =>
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
