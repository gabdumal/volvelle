import { useMutation, useQueryClient } from "@tanstack/react-query";

import type {
  RequestToCreateSimulation_Deserialize as RequestToCreateSimulationDeserialize,
  RequestToUpdateAnnotationsOfSimulation,
} from "@/shared/api/generated/simulations/commands";

import { apiOfSimulation } from "@/features/simulations/api/api-of-simulation";
import { keysOfSimulation } from "@/features/simulations/api/queries-of-simulation";

const invalidateQueue = async (queryClient: ReturnType<typeof useQueryClient>): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: keysOfSimulation.queue() }),
    queryClient.invalidateQueries({ queryKey: keysOfSimulation.queueStatus() }),
  ]);
};

const useCreateMutationOfSimulation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request: RequestToCreateSimulationDeserialize) =>
      await apiOfSimulation.create(request),
    onSuccess: async (simulation) => {
      queryClient.setQueryData(keysOfSimulation.detail(simulation.id), simulation);
      await Promise.all([
        invalidateQueue(queryClient),
        queryClient.invalidateQueries({
          queryKey: keysOfSimulation.listOfVariant(simulation.idOfVariant),
        }),
      ]);
    },
  });
};

const useUpdateAnnotationsMutationOfSimulation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request: RequestToUpdateAnnotationsOfSimulation) =>
      await apiOfSimulation.updateAnnotations(request),
    onSuccess: async (simulation) => {
      queryClient.setQueryData(keysOfSimulation.detail(simulation.id), simulation);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.queue() }),
        queryClient.invalidateQueries({
          queryKey: keysOfSimulation.listOfVariant(simulation.idOfVariant),
        }),
      ]);
    },
  });
};

const useLifecycleMutationOfSimulation = (
  operation: "pause" | "resume" | "stop" | "cancel",
  idOfSimulation: string,
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => await apiOfSimulation[operation](idOfSimulation),
    onSuccess: async (simulation) => {
      queryClient.setQueryData(keysOfSimulation.detail(idOfSimulation), simulation);
      await Promise.all([
        invalidateQueue(queryClient),
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.trials(idOfSimulation) }),
        queryClient.invalidateQueries({ queryKey: keysOfSimulation.summary(idOfSimulation) }),
      ]);
    },
  });
};

export {
  useCreateMutationOfSimulation,
  useLifecycleMutationOfSimulation,
  useUpdateAnnotationsMutationOfSimulation,
};
