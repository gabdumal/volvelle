import { mutationOptions, useMutation, useQueryClient } from "@tanstack/react-query";

import type {
  RequestToCreateSimulation_Deserialize as RequestToCreateSimulationDeserialize,
  RequestToUpdateSimulationAnnotations,
} from "@/shared/api/generated/simulations/commands";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";
import { mutationFunctionWithDevelopmentState } from "@/shared/mutation/mutation-function-with-development-state";
import {
  invalidateQueriesInQueryCache,
  removeQueriesFromQueryCache,
  synchronizeQueryInQueryCache,
} from "@/shared/query/operations-of-query-cache";

const removeSimulationQueriesFromCache = (
  queryClient: ReturnType<typeof useQueryClient>,
  idOfSimulation: string,
): void => {
  removeQueriesFromQueryCache(queryClient, [
    keysOfSimulation.detail(idOfSimulation),
    keysOfSimulation.summary(idOfSimulation),
    keysOfSimulation.trials(idOfSimulation),
  ]);
};

const mutationsOfSimulation = {
  create: () =>
    mutationOptions({
      mutationFn: mutationFunctionWithDevelopmentState(
        "simulations:create",
        async (request: RequestToCreateSimulationDeserialize) =>
          await apiOfSimulation.create(request),
      ),
      mutationKey: ["simulations", "create"],
    }),
  updateAnnotations: () =>
    mutationOptions({
      mutationFn: mutationFunctionWithDevelopmentState(
        "simulations:update-annotations",
        async (request: RequestToUpdateSimulationAnnotations) =>
          await apiOfSimulation.updateAnnotations(request),
      ),
      mutationKey: ["simulations", "update-annotations"],
    }),
};

const useCreateMutationOfSimulation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfSimulation.create(),
    onSuccess: async (simulation) => {
      synchronizeQueryInQueryCache({
        data: simulation,
        queryClient,
        queryKey: keysOfSimulation.detail(simulation.id),
      });
      await invalidateQueriesInQueryCache(queryClient, [
        keysOfSimulation.queue(),
        keysOfSimulation.queueStatus(),
        keysOfSimulation.list(simulation.idOfVariant),
      ]);
    },
  });
};

const useUpdateAnnotationsMutationOfSimulation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationsOfSimulation.updateAnnotations(),
    onSuccess: async (simulation) => {
      synchronizeQueryInQueryCache({
        data: simulation,
        queryClient,
        queryKey: keysOfSimulation.detail(simulation.id),
      });
      await invalidateQueriesInQueryCache(queryClient, [
        keysOfSimulation.queue(),
        keysOfSimulation.list(simulation.idOfVariant),
      ]);
    },
  });
};

interface RequestOfDeleteSimulation {
  idOfSimulation: string;
  idOfVariant: string;
}

const useDeleteMutationOfSimulation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ idOfSimulation }: RequestOfDeleteSimulation) =>
      await apiOfSimulation.delete(idOfSimulation),
    onSuccess: async (_data, { idOfSimulation, idOfVariant }) => {
      removeSimulationQueriesFromCache(queryClient, idOfSimulation);
      await invalidateQueriesInQueryCache(queryClient, [
        keysOfSimulation.queue(),
        keysOfSimulation.queueStatus(),
        keysOfSimulation.list(idOfVariant),
      ]);
    },
  });
};

const useLifecycleMutationOfSimulation = (
  operation: "pause" | "resume" | "stop" | "cancel",
  idOfSimulation: string,
  onError: (error: Error) => void,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => await apiOfSimulation[operation](idOfSimulation),
    onError,
    onSuccess: async (simulation) => {
      synchronizeQueryInQueryCache({
        data: simulation,
        queryClient,
        queryKey: keysOfSimulation.detail(idOfSimulation),
      });
      await invalidateQueriesInQueryCache(queryClient, [
        keysOfSimulation.queue(),
        keysOfSimulation.queueStatus(),
        keysOfSimulation.list(simulation.idOfVariant),
        keysOfSimulation.trials(idOfSimulation),
        keysOfSimulation.summary(idOfSimulation),
      ]);
    },
  });
};

export {
  useCreateMutationOfSimulation,
  useDeleteMutationOfSimulation,
  useLifecycleMutationOfSimulation,
  useUpdateAnnotationsMutationOfSimulation,
};
