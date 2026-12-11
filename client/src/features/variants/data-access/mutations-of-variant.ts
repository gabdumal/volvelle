import { mutationOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import type {
  ResponseOfSimulationDetails,
  SimulationInVariantList_Serialize,
} from "@/shared/api/generated/simulations/commands";
import type {
  RequestToCreateVariant_Deserialize as RequestToCreateVariantDeserialize,
  RequestToUpdateVariantActivations,
  RequestToUpdateVariantAnnotations_Deserialize,
} from "@/shared/api/generated/variants/commands";

import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { apiOfVariant } from "@/features/variants/data-access/api-of-variant";
import { keysOfVariant } from "@/features/variants/data-access/queries-of-variant";
import { mutationFunctionWithDevelopmentState } from "@/shared/mutation/mutation-function-with-development-state";
import {
  invalidateQueriesInQueryCache,
  removeQueriesFromQueryCache,
} from "@/shared/query/operations-of-query-cache";

type RequestToUpdateVariantAnnotationsDeserialize = RequestToUpdateVariantAnnotations_Deserialize;

interface RequestOfDeleteVariant {
  idOfPrototype: string;
  idOfVariant: string;
}

const mutationsOfVariant = {
  create: () =>
    mutationOptions({
      mutationFn: mutationFunctionWithDevelopmentState(
        "variants:create",
        async (request: RequestToCreateVariantDeserialize) => await apiOfVariant.create(request),
      ),
      mutationKey: ["variants", "create"],
    }),
  delete: () =>
    mutationOptions({
      mutationFn: async ({ idOfPrototype, idOfVariant }: RequestOfDeleteVariant) =>
        await apiOfVariant.delete(idOfPrototype, idOfVariant),
      mutationKey: ["variants", "delete"],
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

const removeSimulationQueriesOfVariant = (
  queryClient: ReturnType<typeof useQueryClient>,
  idOfVariant: string,
): void => {
  const simulationsInList =
    queryClient.getQueryData<SimulationInVariantList_Serialize[]>(
      keysOfSimulation.list(idOfVariant),
    ) ?? [];
  const idsOfSimulations = new Set(simulationsInList.map((simulation) => simulation.id));

  for (const [, simulation] of queryClient.getQueriesData<ResponseOfSimulationDetails>({
    queryKey: keysOfSimulation.details(),
  })) {
    if (simulation?.idOfVariant === idOfVariant) {
      idsOfSimulations.add(simulation.id);
    }
  }

  removeQueriesFromQueryCache(queryClient, [
    keysOfSimulation.list(idOfVariant),
    keysOfSimulation.creationRequirements(idOfVariant),
    ...Array.from(idsOfSimulations).flatMap((idOfSimulation) => [
      keysOfSimulation.detail(idOfSimulation),
      keysOfSimulation.summary(idOfSimulation),
      keysOfSimulation.trials(idOfSimulation),
    ]),
  ]);
  queryClient.removeQueries({ queryKey: keysOfSimulation.agentConfigurations(idOfVariant, []) });
};

const useDeleteMutationOfVariant = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfVariant.delete(),
    onSuccess: async (_data, { idOfPrototype, idOfVariant }) => {
      removeSimulationQueriesOfVariant(queryClient, idOfVariant);
      await invalidateQueriesInQueryCache(queryClient, [
        keysOfVariant.list(idOfPrototype),
        keysOfSimulation.queue(),
        keysOfSimulation.queueStatus(),
      ]);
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
  useDeleteMutationOfVariant,
  useUpdateActivationMutationOfVariant,
  useUpdateAnnotationsMutationOfVariant,
};
