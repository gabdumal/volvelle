import {
  SCHEMA_OF_DELETE_SIMULATION_RESPONSE,
  SCHEMA_OF_LUDII_AGENTS_FOR_GAME,
  SCHEMA_OF_LUDII_REGISTERED_AGENT,
  SCHEMA_OF_QUEUED_SIMULATION,
  SCHEMA_OF_SIMULATION,
  SCHEMA_OF_SIMULATION_QUEUE_STATUS,
  SCHEMA_OF_SIMULATION_SUMMARY,
  SCHEMA_OF_TRIAL,
} from "@/features/simulations/data-access/schemas-of-simulation";
import {
  ErrorFromCommandApi,
  createValidatedCommandExecutor,
  isCommandLoadError,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfSimulation,
  type RequestToCreateSimulation_Deserialize as RequestToCreateSimulationDeserialize,
  type RequestToUpdateAnnotationsOfSimulation,
  commands,
} from "@/shared/api/generated/simulations/commands";
import { ERROR_CODES_OF_SIMULATION } from "@/shared/api/generated/simulations/errors";

class ErrorFromSimulationApi extends ErrorFromCommandApi<CommandErrorOfSimulation> {
  public constructor(error: CommandErrorOfSimulation) {
    super(error, "ErrorFromSimulationApi");
  }
}

const executeSimulationCommand = createValidatedCommandExecutor<CommandErrorOfSimulation>(
  (error) => new ErrorFromSimulationApi(error),
);

const apiOfSimulation = {
  cancel: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.cancelSimulation(idOfSimulation),
      commandName: "cancel simulation",
      nameOfResource: "cancelled simulation",
      schema: SCHEMA_OF_SIMULATION,
    }),
  create: async (request: RequestToCreateSimulationDeserialize) =>
    await executeSimulationCommand({
      command: async () => await commands.createSimulation(request),
      commandName: "create simulation",
      nameOfResource: "created simulation",
      schema: SCHEMA_OF_SIMULATION,
    }),
  delete: async (idOfSimulation: string): Promise<null> =>
    await executeSimulationCommand({
      command: async () => await commands.deleteSimulation(idOfSimulation),
      commandName: "delete simulation",
      nameOfResource: "simulation deletion",
      schema: SCHEMA_OF_DELETE_SIMULATION_RESPONSE,
    }),
  get: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.getSimulation(idOfSimulation),
      commandName: "load simulation",
      nameOfResource: "simulation",
      schema: SCHEMA_OF_SIMULATION,
    }),
  getQueueStatus: async () =>
    await executeSimulationCommand({
      command: async () => await commands.getSimulationQueueStatus(),
      commandName: "load simulation queue status",
      nameOfResource: "simulation queue status",
      schema: SCHEMA_OF_SIMULATION_QUEUE_STATUS,
    }),
  getSummary: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.getSimulationSummary(idOfSimulation),
      commandName: "load simulation results",
      nameOfResource: "simulation summary",
      schema: SCHEMA_OF_SIMULATION_SUMMARY,
    }),
  inspectLudiiAgentsForVariant: async (idOfVariant: string, registeredNames: string[]) =>
    await executeSimulationCommand({
      command: async () =>
        await commands.inspectLudiiAgentsForVariant(idOfVariant, registeredNames),
      commandName: "inspect selected Ludii agent configurations",
      nameOfResource: "selected Ludii agent configurations",
      schema: SCHEMA_OF_LUDII_REGISTERED_AGENT.array(),
    }),
  listLudiiAgentsForVariant: async (idOfVariant: string) =>
    await executeSimulationCommand({
      command: async () => await commands.listLudiiAgentsForVariant(idOfVariant),
      commandName: "load agents compatible with this variant",
      nameOfResource: "game-compatible Ludii agents",
      schema: SCHEMA_OF_LUDII_AGENTS_FOR_GAME,
    }),
  listOfVariant: async (idOfVariant: string) =>
    await executeSimulationCommand({
      command: async () => await commands.listSimulationsOfVariant(idOfVariant),
      commandName: "load simulations for this variant",
      nameOfResource: "variant simulations",
      schema: SCHEMA_OF_SIMULATION.array(),
    }),
  listQueued: async () =>
    await executeSimulationCommand({
      command: async () => await commands.listQueuedSimulations(),
      commandName: "load queued simulations",
      nameOfResource: "simulation queue",
      schema: SCHEMA_OF_QUEUED_SIMULATION.array(),
    }),
  listTrials: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.listTrialsOfSimulation(idOfSimulation),
      commandName: "load simulation trials",
      nameOfResource: "simulation trials",
      schema: SCHEMA_OF_TRIAL.array(),
    }),
  pause: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.pauseSimulation(idOfSimulation),
      commandName: "pause simulation",
      nameOfResource: "paused simulation",
      schema: SCHEMA_OF_SIMULATION,
    }),
  resume: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.resumeSimulation(idOfSimulation),
      commandName: "resume simulation",
      nameOfResource: "resumed simulation",
      schema: SCHEMA_OF_SIMULATION,
    }),
  stop: async (idOfSimulation: string) =>
    await executeSimulationCommand({
      command: async () => await commands.stopSimulation(idOfSimulation),
      commandName: "stop simulation",
      nameOfResource: "stopped simulation",
      schema: SCHEMA_OF_SIMULATION,
    }),
  updateAnnotations: async (request: RequestToUpdateAnnotationsOfSimulation) =>
    await executeSimulationCommand({
      command: async () => await commands.updateAnnotationsOfSimulation(request),
      commandName: "update simulation details",
      nameOfResource: "updated simulation",
      schema: SCHEMA_OF_SIMULATION,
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
