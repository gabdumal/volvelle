import { mutationOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import type {
  RequestToUpdateActivationOfVariants,
  RequestToUpdateAnnotationsOfVariant,
} from "@/shared/api/generated/variants/commands";

import { apiOfVariant } from "@/features/variants/data-access/api-of-variant";
import { keysOfVariant } from "@/features/variants/data-access/queries-of-variant";
import {
  invalidateQueriesInQueryCache,
  synchronizeQueryInQueryCache,
} from "@/shared/query/operations-of-query-cache";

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
      synchronizeQueryInQueryCache({
        data: catalogue,
        queryClient,
        queryKey: keysOfVariant.catalogue(catalogue.idOfPrototype),
      });
      await invalidateQueriesInQueryCache(queryClient, [
        keysOfVariant.catalogue(catalogue.idOfPrototype),
      ]);
    },
  });
};

const useUpdateAnnotationsMutationOfVariant = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfVariant.updateAnnotations(),
    onSuccess: async (variant) => {
      await invalidateQueriesInQueryCache(queryClient, [
        keysOfVariant.catalogue(variant.idOfPrototype),
      ]);
    },
  });
};

export {
  mutationsOfVariant,
  useUpdateActivationMutationOfVariant,
  useUpdateAnnotationsMutationOfVariant,
};
