import { SCHEMA_OF_LUDII_AGENTS_FOR_GAME } from "@/features/simulations/api/schemas-of-simulation";
import {
  ErrorForInvalidCommandResponse,
  ErrorFromCommandApi,
  ErrorFromCommandTransport,
  executeCommand,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfSimulation,
  type DtoOfLudiiAgentsForGame,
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

const apiOfSimulation = {
  listLudiiAgentsForVariant: async (idOfVariant: string): Promise<DtoOfLudiiAgentsForGame> => {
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
};

const isAgentDiscoveryErrorOfSimulation = (error: unknown): boolean =>
  error instanceof ErrorFromSimulationApi &&
  (error.code === ERROR_CODES_OF_SIMULATION.ludiiRuntimeUnavailable ||
    error.code === ERROR_CODES_OF_SIMULATION.invalidIdOfVariant);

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
};
