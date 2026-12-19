import { useMutation, useQueryClient } from "@tanstack/react-query";

import type {
  RequestToCreateSimulation_Deserialize as RequestToCreateSimulationDeserialize,
  RequestToUpdateSimulationAnnotations,
  ResponseOfSimulationDetails_Serialize,
} from "@/shared/api/generated/simulations/commands";

import { apiOfSimulation } from "@/features/simulations/data-access/api-of-simulation";
import { keysOfSimulation } from "@/features/simulations/data-access/queries-of-simulation";

const removeSimulationQueriesFromCache = (
  queryClient: ReturnType<typeof useQueryClient>,
  idOfSimulation: string,
): void => {
  queryClient.removeQueries({ exact: true, queryKey: keysOfSimulation.detail(idOfSimulation) });
  queryClient.removeQueries({ exact: true, queryKey: keysOfSimulation.summary(idOfSimulation) });
  queryClient.removeQueries({ exact: true, queryKey: keysOfSimulation.trials(idOfSimulation) });
  queryClient.removeQueries({ queryKey: keysOfSimulation.trialResults(idOfSimulation) });
};

const useCreateMutationOfSimulation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (request: RequestToCreateSimulationDeserialize) =>
      await apiOfSimulation.create(request),
    mutationKey: ["simulations", "create"],
    onSuccess: async (simulation) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.list(simulation.idOfVariant) }),
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.queue() }),
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.queueStatus() }),
      ]);
    },
  });
};

const useUpdateAnnotationsMutationOfSimulation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (request: RequestToUpdateSimulationAnnotations) =>
      await apiOfSimulation.updateAnnotations(request),
    mutationKey: ["simulations", "update-annotations"],
    onSuccess: async (simulation) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.detail(simulation.id) }),
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.list(simulation.idOfVariant) }),
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.queue() }),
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.list(idOfVariant) }),
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.queue() }),
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.queueStatus() }),
      ]);
    },
  });
};

const useLifecycleMutationOfSimulation = (
  operation: "pause" | "resume" | "cancel",
  idOfSimulation: string,
  onError: (error: Error) => void,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => await apiOfSimulation[operation](idOfSimulation),
    onError,
    onSuccess: (lifecycle) => {
      queryClient.setQueryData<ResponseOfSimulationDetails_Serialize>(
        keysOfSimulation.detail(idOfSimulation),
        (previous) =>
          previous
            ? {
                ...previous,
                finishedAt: lifecycle.finishedAt,
                messageOfFailure: lifecycle.messageOfFailure,
                startedAt: lifecycle.startedAt,
                status: lifecycle.status,
                updatedAt: lifecycle.updatedAt,
              }
            : previous,
      );
    },
  });
};

export {
  useCreateMutationOfSimulation,
  useDeleteMutationOfSimulation,
  useLifecycleMutationOfSimulation,
  useUpdateAnnotationsMutationOfSimulation,
};
