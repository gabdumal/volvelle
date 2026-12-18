import { z } from "zod";

import {
  SCHEMA_OF_DELETE_SIMULATION_RESPONSE,
  SCHEMA_OF_LUDII_REGISTERED_AGENT,
  SCHEMA_OF_SIMULATION_CREATION,
  SCHEMA_OF_SIMULATION_CREATION_REQUIREMENTS,
  SCHEMA_OF_SIMULATION_DETAILS,
  SCHEMA_OF_SIMULATION_IN_QUEUE,
  SCHEMA_OF_SIMULATION_IN_VARIANT_LIST,
  SCHEMA_OF_SIMULATION_LIFECYCLE,
  SCHEMA_OF_SIMULATION_QUEUE_STATUS,
  SCHEMA_OF_SIMULATION_SUMMARY,
  SCHEMA_OF_SIMULATION_UPDATE,
  SCHEMA_OF_TRIAL_PAGE,
} from "@/features/simulations/data-access/schemas-of-simulation";
import {
  ErrorFromCommandApi,
  createValidatedCommandExecutor,
  isCommandLoadError,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfSimulation,
  type LudiiAgentsForGame,
  type RequestToCreateSimulation_Deserialize as RequestToCreateSimulationDeserialize,
  type RequestToUpdateSimulationAnnotations,
  type ResponseOfSimulationCreation_Serialize,
  type ResponseOfSimulationUpdate_Serialize,
  commands,
} from "@/shared/api/generated/simulations/commands";
import { ERROR_CODES_OF_SIMULATION } from "@/shared/api/generated/simulations/errors";

class ErrorFromSimulationApi extends ErrorFromCommandApi<CommandErrorOfSimulation> {
  public constructor(error: CommandErrorOfSimulation) {
    super(error, "ErrorFromSimulationApi");
  }
}

const COUNT_OF_TRIALS_PER_PAGE = 50;

const executeSimulationCommand = createValidatedCommandExecutor<CommandErrorOfSimulation>(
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
      schema: SCHEMA_OF_SIMULATION_LIFECYCLE,
    }),
  create: async (
    request: RequestToCreateSimulationDeserialize,
  ): Promise<ResponseOfSimulationCreation_Serialize> =>
    await executeSimulationCommand({
      command: async () => await commands.createSimulation(request),
      commandIdentifier: "create_simulation",
      commandName: "create simulation",
      nameOfResource: "simulation creation",
      schema: SCHEMA_OF_SIMULATION_CREATION,
    }),
  delete: async (idOfSimulation: string): Promise<null> =>
    await executeSimulationCommand({
      command: async () => await commands.deleteSimulation(idOfSimulation),
      commandIdentifier: "delete_simulation",
      commandName: "delete simulation",
      nameOfResource: "simulation deletion",
      schema: SCHEMA_OF_DELETE_SIMULATION_RESPONSE,
    }),
  get: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.getSimulation(idOfSimulation),
      commandIdentifier: "get_simulation",
      commandName: "load simulation",
      nameOfResource: "simulation details",
      schema: SCHEMA_OF_SIMULATION_DETAILS,
    }),
  getCreationRequirements: async (idOfVariant: string) =>
    await executeSimulationCommand<
      Pick<LudiiAgentsForGame, "countOfPlayers" | "registeredAgentNames">
    >({
      command: async () => await commands.listLudiiAgentsForVariant(idOfVariant),
      commandIdentifier: "list_ludii_agents_for_variant",
      commandName: "load simulation creation requirements",
      nameOfResource: "simulation creation requirements",
      schema: SCHEMA_OF_SIMULATION_CREATION_REQUIREMENTS,
    }),
  getQueueStatus: async () =>
    await executeSimulationCommand({
      command: async () => await commands.getSimulationQueueStatus(),
      commandIdentifier: "get_simulation_queue_status",
      commandName: "load simulation queue status",
      nameOfResource: "simulation queue status",
      schema: SCHEMA_OF_SIMULATION_QUEUE_STATUS,
    }),
  getSummary: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.getSimulationSummary(idOfSimulation),
      commandIdentifier: "get_simulation_summary",
      commandName: "load simulation results",
      nameOfResource: "simulation summary",
      schema: SCHEMA_OF_SIMULATION_SUMMARY,
    }),
  getTrialResult: async (idOfTrial: string) =>
    await executeSimulationCommand({
      command: async () => await commands.getTrialResult(idOfTrial),
      commandIdentifier: "get_trial_result",
      commandName: "load complete Trial result",
      nameOfResource: "Trial result",
      schema: z.string().nullable(),
    }),
  inspectAgents: async (idOfVariant: string, registeredNames: string[]) =>
    await executeSimulationCommand({
      command: async () =>
        await commands.inspectLudiiAgentsForVariant(idOfVariant, registeredNames),
      commandIdentifier: "inspect_ludii_agents_for_variant",
      commandName: "inspect selected Ludii agent configurations",
      nameOfResource: "selected Ludii agent configurations",
      schema: z.array(SCHEMA_OF_LUDII_REGISTERED_AGENT),
    }),
  list: async (idOfVariant: string) =>
    await executeSimulationCommand({
      command: async () => await commands.listSimulationsOfVariant(idOfVariant),
      commandIdentifier: "list_simulations_of_variant",
      commandName: "load simulations for this variant",
      nameOfResource: "simulation list",
      schema: SCHEMA_OF_SIMULATION_IN_VARIANT_LIST.array(),
    }),
  listQueued: async () =>
    await executeSimulationCommand({
      command: async () => await commands.listQueuedSimulations(),
      commandIdentifier: "list_queued_simulations",
      commandName: "load queued simulations",
      nameOfResource: "simulation queue",
      schema: SCHEMA_OF_SIMULATION_IN_QUEUE.array(),
    }),
  listTrials: async (idOfSimulation: string, offset = 0) =>
    await executeSimulationCommand({
      command: async () =>
        await commands.listTrialsOfSimulation(idOfSimulation, COUNT_OF_TRIALS_PER_PAGE, offset),
      commandIdentifier: "list_trials_of_simulation",
      commandName: "load simulation trial page",
      nameOfResource: "simulation trial page",
      schema: SCHEMA_OF_TRIAL_PAGE,
    }),
  pause: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.pauseSimulation(idOfSimulation),
      commandIdentifier: "pause_simulation",
      commandName: "pause simulation",
      nameOfResource: "simulation lifecycle",
      schema: SCHEMA_OF_SIMULATION_LIFECYCLE,
    }),
  resume: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.resumeSimulation(idOfSimulation),
      commandIdentifier: "resume_simulation",
      commandName: "resume simulation",
      nameOfResource: "simulation lifecycle",
      schema: SCHEMA_OF_SIMULATION_LIFECYCLE,
    }),
  updateAnnotations: async (
    request: RequestToUpdateSimulationAnnotations,
  ): Promise<ResponseOfSimulationUpdate_Serialize> =>
    await executeSimulationCommand({
      command: async () => await commands.updateAnnotationsOfSimulation(request),
      commandIdentifier: "update_annotations_of_simulation",
      commandName: "update simulation details",
      nameOfResource: "simulation update",
      schema: SCHEMA_OF_SIMULATION_UPDATE,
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
