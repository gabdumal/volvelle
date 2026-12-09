import { mutationOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import type {
  RequestToCreateVariant_Deserialize as RequestToCreateVariantDeserialize,
  RequestToUpdateVariantActivations,
  RequestToUpdateVariantAnnotations_Deserialize,
} from "@/shared/api/generated/variants/commands";

import { apiOfVariant } from "@/features/variants/data-access/api-of-variant";
import { keysOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { mutationFunctionWithDevelopmentState } from "@/shared/mutation/mutation-function-with-development-state";
import { invalidateQueriesInQueryCache } from "@/shared/query/operations-of-query-cache";

type RequestToUpdateVariantAnnotationsDeserialize = RequestToUpdateVariantAnnotations_Deserialize;

const mutationsOfVariant = {
  create: () =>
    mutationOptions({
      mutationFn: mutationFunctionWithDevelopmentState(
        "variants:create",
        async (request: RequestToCreateVariantDeserialize) => await apiOfVariant.create(request),
      ),
      mutationKey: ["variants", "create"],
    }),
  updateActivation: () =>
    mutationOptions({
      mutationFn: async (request: RequestToUpdateVariantActivations) =>
        await apiOfVariant.updateActivation(request),
      mutationKey: ["variants", "update-activation"],
    }),
  updateAnnotations: () =>
    mutationOptions({
      mutationFn: mutationFunctionWithDevelopmentState(
        "variants:update-annotations",
        async (request: RequestToUpdateVariantAnnotationsDeserialize) =>
          await apiOfVariant.updateAnnotations(request),
      ),
      mutationKey: ["variants", "update-annotations"],
    }),
};

const useCreateVariantMutationOfVariant = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfVariant.create(),
    onSuccess: async ({ variant }) => {
      await invalidateQueriesInQueryCache(queryClient, [keysOfVariant.list(variant.idOfPrototype)]);
    },
  });
};

const useUpdateActivationMutationOfVariant = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfVariant.updateActivation(),
    onSuccess: async (_data, request) => {
      await invalidateQueriesInQueryCache(queryClient, [keysOfVariant.list(request.idOfPrototype)]);
    },
  });
};

const useUpdateAnnotationsMutationOfVariant = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfVariant.updateAnnotations(),
    onSuccess: async (variant) => {
      await invalidateQueriesInQueryCache(queryClient, [keysOfVariant.list(variant.idOfPrototype)]);
    },
  });
};

export {
  useCreateVariantMutationOfVariant,
  useUpdateActivationMutationOfVariant,
  useUpdateAnnotationsMutationOfVariant,
};
