import {
  ErrorFromCommandApi,
  createCommandExecutor,
  isCommandLoadError,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfSimulation,
  type RequestToCreateSimulation_Deserialize as RequestToCreateSimulationDeserialize,
  type RequestToUpdateSimulationAnnotations,
  type ResponseOfSimulationCreation_Serialize,
  type ResponseOfSimulationUpdate_Serialize,
  type TrialInSimulationList_Serialize,
  commands,
} from "@/shared/api/generated/simulations/commands";
import { ERROR_CODES_OF_SIMULATION } from "@/shared/api/generated/simulations/errors";

class ErrorFromSimulationApi extends ErrorFromCommandApi<CommandErrorOfSimulation> {
  public constructor(error: CommandErrorOfSimulation) {
    super(error, "ErrorFromSimulationApi");
  }
}

const executeSimulationCommand = createCommandExecutor<CommandErrorOfSimulation>(
  "simulations",
  (error) => new ErrorFromSimulationApi(error),
);

const apiOfSimulation = {
  cancel: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.cancelSimulation(idOfSimulation),
      commandIdentifier: "cancel_simulation",
      commandName: "cancel simulation",
      nameOfResource: "simulation lifecycle",
    }),
  create: async (
    request: RequestToCreateSimulationDeserialize,
  ): Promise<ResponseOfSimulationCreation_Serialize> =>
    await executeSimulationCommand({
      command: async () => await commands.createSimulation(request),
      commandIdentifier: "create_simulation",
      commandName: "create simulation",
      nameOfResource: "simulation creation",
    }),
  delete: async (idOfSimulation: string): Promise<null> =>
    await executeSimulationCommand({
      command: async () => await commands.deleteSimulation(idOfSimulation),
      commandIdentifier: "delete_simulation",
      commandName: "delete simulation",
      nameOfResource: "simulation deletion",
    }),
  get: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.getSimulation(idOfSimulation),
      commandIdentifier: "get_simulation",
      commandName: "load simulation",
      nameOfResource: "simulation details",
    }),
  getCreationRequirements: async (idOfVariant: string) =>
    await executeSimulationCommand({
      command: async () => await commands.listLudiiAgentsForVariant(idOfVariant),
      commandIdentifier: "list_ludii_agents_for_variant",
      commandName: "load simulation creation requirements",
      nameOfResource: "simulation creation requirements",
    }),
  getQueueStatus: async () =>
    await executeSimulationCommand({
      command: async () => await commands.getSimulationQueueStatus(),
      commandIdentifier: "get_simulation_queue_status",
      commandName: "load simulation queue status",
      nameOfResource: "simulation queue status",
    }),
  getProgress: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.getSimulationProgress(idOfSimulation),
      commandIdentifier: "get_simulation_progress",
      commandName: "load simulation progress",
      nameOfResource: "simulation progress",
    }),
  getSummary: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.getSimulationSummary(idOfSimulation),
      commandIdentifier: "get_simulation_summary",
      commandName: "load simulation results",
      nameOfResource: "simulation summary",
    }),
  getTrialResult: async (idOfSimulation: string, idOfTrial: string) =>
    await executeSimulationCommand({
      command: async () => await commands.getTrialResult(idOfSimulation, idOfTrial),
      commandIdentifier: "get_trial_result",
      commandName: "load complete Trial result",
      nameOfResource: "Trial result",
    }),
  inspectAgents: async (idOfVariant: string, registeredNames: string[]) =>
    await executeSimulationCommand({
      command: async () =>
        await commands.inspectLudiiAgentsForVariant(idOfVariant, registeredNames),
      commandIdentifier: "inspect_ludii_agents_for_variant",
      commandName: "inspect selected Ludii agent configurations",
      nameOfResource: "selected Ludii agent configurations",
    }),
  list: async (idOfVariant: string) =>
    await executeSimulationCommand({
      command: async () => await commands.listSimulationsOfVariant(idOfVariant),
      commandIdentifier: "list_simulations_of_variant",
      commandName: "load simulations for this variant",
      nameOfResource: "simulation list",
    }),
  listQueued: async () =>
    await executeSimulationCommand({
      command: async () => await commands.listQueuedSimulations(),
      commandIdentifier: "list_queued_simulations",
      commandName: "load queued simulations",
      nameOfResource: "simulation queue",
    }),
  listTrials: async (idOfSimulation: string): Promise<TrialInSimulationList_Serialize[]> =>
    await executeSimulationCommand({
      command: async () => await commands.listTrialsOfSimulation(idOfSimulation),
      commandIdentifier: "list_trials_of_simulation",
      commandName: "load simulation trial history",
      nameOfResource: "simulation trial history",
    }),
  pause: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.pauseSimulation(idOfSimulation),
      commandIdentifier: "pause_simulation",
      commandName: "pause simulation",
      nameOfResource: "simulation lifecycle",
    }),
  resume: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.resumeSimulation(idOfSimulation),
      commandIdentifier: "resume_simulation",
      commandName: "resume simulation",
      nameOfResource: "simulation lifecycle",
    }),
  updateAnnotations: async (
    request: RequestToUpdateSimulationAnnotations,
  ): Promise<ResponseOfSimulationUpdate_Serialize> =>
    await executeSimulationCommand({
      command: async () => await commands.updateAnnotationsOfSimulation(request),
      commandIdentifier: "update_annotations_of_simulation",
      commandName: "update simulation details",
      nameOfResource: "simulation update",
    }),
};

const isAgentDiscoveryErrorOfSimulation = (error: unknown): boolean =>
  error instanceof ErrorFromSimulationApi &&
  (error.code === ERROR_CODES_OF_SIMULATION.ludiiRuntimeUnavailable ||
    error.code === ERROR_CODES_OF_SIMULATION.invalidIdOfVariant);

const isNotFoundErrorOfSimulation = (error: unknown): boolean =>
  error instanceof ErrorFromSimulationApi &&
  (error.code === ERROR_CODES_OF_SIMULATION.invalidIdOfSimulation ||
    error.code === ERROR_CODES_OF_SIMULATION.simulationNotFound);

const isLoadErrorOfSimulation = isCommandLoadError;

export {
  ErrorFromSimulationApi,
  apiOfSimulation,
  isAgentDiscoveryErrorOfSimulation,
  isLoadErrorOfSimulation,
  isNotFoundErrorOfSimulation,
};
