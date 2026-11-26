import {
  SCHEMA_OF_DELETE_PROTOTYPE_RESPONSE,
  SCHEMA_OF_PROTOTYPE,
  SCHEMA_OF_PROTOTYPE_LIST,
  SCHEMA_OF_SUMMARY_OF_PROTOTYPE,
} from "@/features/prototypes/api/prototype.schemas";
import {
  CommandApiError,
  CommandTransportError,
  InvalidCommandErrorResponse,
  executeCommand,
} from "@/shared/api/command-api";
import {
  type CommandErrorOfPrototype,
  type CreateRequestOfPrototype,
  type DtoOfPrototype,
  type DtoOfSummaryOfPrototype,
  type UpdateRequestOfPrototype,
  commands,
} from "@/shared/api/generated/prototypes/commands";
import { ERROR_CODES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/errors";
import { InvalidApiResponseError, validateApiResponse } from "@/shared/api/validate-api-response";

class ApiErrorOfPrototype extends CommandApiError<CommandErrorOfPrototype> {
  public constructor(error: CommandErrorOfPrototype) {
    super(error, "ApiErrorOfPrototype");
  }
}

const apiOfPrototype = {
  create: async (request: CreateRequestOfPrototype): Promise<DtoOfSummaryOfPrototype> => {
    const response = await executeCommand({
      command: async () => await commands.prototypesCreate(request),
      commandName: "create that prototype",
      createError: (error) => new ApiErrorOfPrototype(error),
    });

    return validateApiResponse(SCHEMA_OF_SUMMARY_OF_PROTOTYPE, response, "prototype");
  },
  delete: async (
    idOfProject: DtoOfPrototype["idOfProject"],
    idOfPrototype: DtoOfPrototype["id"],
  ): Promise<null> => {
    const response = await executeCommand({
      command: async () => await commands.prototypesDelete(idOfProject, idOfPrototype),
      commandName: "delete that prototype",
      createError: (error) => new ApiErrorOfPrototype(error),
    });

    return validateApiResponse(SCHEMA_OF_DELETE_PROTOTYPE_RESPONSE, response, "prototype deletion");
  },
  get: async (
    idOfProject: DtoOfPrototype["idOfProject"],
    idOfPrototype: DtoOfPrototype["id"],
  ): Promise<DtoOfPrototype> => {
    const response = await executeCommand({
      command: async () => await commands.prototypesGet(idOfProject, idOfPrototype),
      commandName: "load that prototype",
      createError: (error) => new ApiErrorOfPrototype(error),
    });

    return validateApiResponse(SCHEMA_OF_PROTOTYPE, response, "prototype");
  },
  list: async (idOfProject: DtoOfPrototype["idOfProject"]): Promise<DtoOfSummaryOfPrototype[]> => {
    const response = await executeCommand({
      command: async () => await commands.prototypesList(idOfProject),
      commandName: "load prototypes",
      createError: (error) => new ApiErrorOfPrototype(error),
    });

    return validateApiResponse(SCHEMA_OF_PROTOTYPE_LIST, response, "prototype list");
  },
  update: async (request: UpdateRequestOfPrototype): Promise<DtoOfSummaryOfPrototype> => {
    const response = await executeCommand({
      command: async () => await commands.prototypesUpdate(request),
      commandName: "update that prototype",
      createError: (error) => new ApiErrorOfPrototype(error),
    });

    return validateApiResponse(SCHEMA_OF_SUMMARY_OF_PROTOTYPE, response, "prototype");
  },
};

const isNotFoundErrorOfPrototype = (error: unknown): boolean =>
  error instanceof ApiErrorOfPrototype &&
  (error.code === ERROR_CODES_OF_PROTOTYPE.prototypeWasNotFound ||
    error.code === ERROR_CODES_OF_PROTOTYPE.prototypeIdIsInvalid ||
    error.code === ERROR_CODES_OF_PROTOTYPE.projectWasNotFound ||
    error.code === ERROR_CODES_OF_PROTOTYPE.projectIdIsInvalid);

const isLoadErrorOfPrototype = (error: unknown): boolean =>
  error instanceof ApiErrorOfPrototype ||
  error instanceof CommandTransportError ||
  error instanceof InvalidApiResponseError ||
  error instanceof InvalidCommandErrorResponse;

export { ApiErrorOfPrototype, apiOfPrototype, isLoadErrorOfPrototype, isNotFoundErrorOfPrototype };
