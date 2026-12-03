import {
  SCHEMA_OF_DELETE_SIMULATION_RESPONSE,
  SCHEMA_OF_LUDII_AGENTS_FOR_GAME,
  SCHEMA_OF_LUDII_REGISTERED_AGENT,
  SCHEMA_OF_QUEUED_SIMULATION,
  SCHEMA_OF_SIMULATION,
  SCHEMA_OF_SIMULATION_QUEUE_STATUS,
  SCHEMA_OF_SIMULATION_SUMMARY,
  SCHEMA_OF_TRIAL,
} from "@/features/simulations/api/schemas-of-simulation";
import {
  ErrorForInvalidCommandResponse,
  ErrorFromCommandApi,
  ErrorFromCommandTransport,
  type ResultOfCommand,
  executeCommand,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfSimulation,
  type RequestToCreateSimulation_Deserialize as RequestToCreateSimulationDeserialize,
  type RequestToUpdateAnnotationsOfSimulation,
  commands,
} from "@/shared/api/generated/simulations/commands";
import { ERROR_CODES_OF_SIMULATION } from "@/shared/api/generated/simulations/errors";
import {
  ErrorForInvalidApiResponse,
  validateApiResponse,
} from "@/shared/api/validation-of-api-response";

class ErrorFromSimulationApi extends ErrorFromCommandApi<CommandErrorOfSimulation> {
  public constructor(error: CommandErrorOfSimulation) {
    super(error, "ErrorFromSimulationApi");
  }
}

const createSimulationCommand = async <TData>(
  command: () => Promise<ResultOfCommand<TData, CommandErrorOfSimulation>>,
  commandName: string,
): Promise<TData> =>
  await executeCommand({
    command: async () => await command(),
    commandName,
    createError: (error) => new ErrorFromSimulationApi(error),
  });

const apiOfSimulation = {
  cancel: async (idOfSimulation: string) => {
    const response = await createSimulationCommand(
      async () => await commands.cancelSimulation(idOfSimulation),
      "cancel simulation",
    );
    return validateApiResponse(SCHEMA_OF_SIMULATION, response, "cancelled simulation");
  },
  create: async (request: RequestToCreateSimulationDeserialize) => {
    const response = await createSimulationCommand(
      async () => await commands.createSimulation(request),
      "create simulation",
    );
    return validateApiResponse(SCHEMA_OF_SIMULATION, response, "created simulation");
  },
  delete: async (idOfSimulation: string): Promise<null> => {
    const response = await createSimulationCommand(
      async () => await commands.deleteSimulation(idOfSimulation),
      "delete simulation",
    );
    return validateApiResponse(
      SCHEMA_OF_DELETE_SIMULATION_RESPONSE,
      response,
      "simulation deletion",
    );
  },
  get: async (idOfSimulation: string) => {
    const response = await createSimulationCommand(
      async () => await commands.getSimulation(idOfSimulation),
      "load simulation",
    );
    return validateApiResponse(SCHEMA_OF_SIMULATION, response, "simulation");
  },
  getQueueStatus: async () => {
    const response = await createSimulationCommand(
      async () => await commands.getSimulationQueueStatus(),
      "load simulation queue status",
    );
    return validateApiResponse(
      SCHEMA_OF_SIMULATION_QUEUE_STATUS,
      response,
      "simulation queue status",
    );
  },
  getSummary: async (idOfSimulation: string) => {
    const response = await createSimulationCommand(
      async () => await commands.getSimulationSummary(idOfSimulation),
      "load simulation results",
    );
    return validateApiResponse(SCHEMA_OF_SIMULATION_SUMMARY, response, "simulation summary");
  },
  inspectLudiiAgentsForVariant: async (idOfVariant: string, registeredNames: string[]) => {
    const response = await executeCommand({
      command: async () =>
        await commands.inspectLudiiAgentsForVariant(idOfVariant, registeredNames),
      commandName: "inspect selected Ludii agent configurations",
      createError: (error) => new ErrorFromSimulationApi(error),
    });
    return validateApiResponse(
      SCHEMA_OF_LUDII_REGISTERED_AGENT.array(),
      response,
      "selected Ludii agent configurations",
    );
  },
  listLudiiAgentsForVariant: async (idOfVariant: string) => {
    const response = await executeCommand({
      command: async () => await commands.listLudiiAgentsForVariant(idOfVariant),
      commandName: "load agents compatible with this variant",
      createError: (error) => new ErrorFromSimulationApi(error),
    });
    return validateApiResponse(
      SCHEMA_OF_LUDII_AGENTS_FOR_GAME,
      response,
      "game-compatible Ludii agents",
    );
  },
  listOfVariant: async (idOfVariant: string) => {
    const response = await createSimulationCommand(
      async () => await commands.listSimulationsOfVariant(idOfVariant),
      "load simulations for this variant",
    );
    return validateApiResponse(SCHEMA_OF_SIMULATION.array(), response, "variant simulations");
  },
  listQueued: async () => {
    const response = await createSimulationCommand(
      async () => await commands.listQueuedSimulations(),
      "load queued simulations",
    );
    return validateApiResponse(SCHEMA_OF_QUEUED_SIMULATION.array(), response, "simulation queue");
  },
  listTrials: async (idOfSimulation: string) => {
    const response = await createSimulationCommand(
      async () => await commands.listTrialsOfSimulation(idOfSimulation),
      "load simulation trials",
    );
    return validateApiResponse(SCHEMA_OF_TRIAL.array(), response, "simulation trials");
  },
  pause: async (idOfSimulation: string) => {
    const response = await createSimulationCommand(
      async () => await commands.pauseSimulation(idOfSimulation),
      "pause simulation",
    );
    return validateApiResponse(SCHEMA_OF_SIMULATION, response, "paused simulation");
  },
  resume: async (idOfSimulation: string) => {
    const response = await createSimulationCommand(
      async () => await commands.resumeSimulation(idOfSimulation),
      "resume simulation",
    );
    return validateApiResponse(SCHEMA_OF_SIMULATION, response, "resumed simulation");
  },
  stop: async (idOfSimulation: string) => {
    const response = await createSimulationCommand(
      async () => await commands.stopSimulation(idOfSimulation),
      "stop simulation",
    );
    return validateApiResponse(SCHEMA_OF_SIMULATION, response, "stopped simulation");
  },
  updateAnnotations: async (request: RequestToUpdateAnnotationsOfSimulation) => {
    const response = await createSimulationCommand(
      async () => await commands.updateAnnotationsOfSimulation(request),
      "update simulation details",
    );
    return validateApiResponse(SCHEMA_OF_SIMULATION, response, "updated simulation");
  },
};

const isAgentDiscoveryErrorOfSimulation = (error: unknown): boolean =>
  error instanceof ErrorFromSimulationApi &&
  (error.code === ERROR_CODES_OF_SIMULATION.ludiiRuntimeUnavailable ||
    error.code === ERROR_CODES_OF_SIMULATION.invalidIdOfVariant);

const isNotFoundErrorOfSimulation = (error: unknown): boolean =>
  error instanceof ErrorFromSimulationApi &&
  error.code === ERROR_CODES_OF_SIMULATION.invalidIdOfSimulation;

const isLoadErrorOfSimulation = (error: unknown): boolean =>
  error instanceof ErrorFromSimulationApi ||
  error instanceof ErrorFromCommandTransport ||
  error instanceof ErrorForInvalidApiResponse ||
  error instanceof ErrorForInvalidCommandResponse;

export {
  ErrorFromSimulationApi,
  apiOfSimulation,
  isAgentDiscoveryErrorOfSimulation,
  isLoadErrorOfSimulation,
  isNotFoundErrorOfSimulation,
};
