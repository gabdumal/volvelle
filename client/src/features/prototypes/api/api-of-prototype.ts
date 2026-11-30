import {
  SCHEMA_OF_DELETE_PROTOTYPE_RESPONSE,
  SCHEMA_OF_PROTOTYPE,
  SCHEMA_OF_PROTOTYPE_LIST,
  SCHEMA_OF_SUMMARY_OF_PROTOTYPE,
} from "@/features/prototypes/api/schemas-of-prototype";
import {
  ErrorForInvalidCommandResponse,
  ErrorFromCommandApi,
  ErrorFromCommandTransport,
  executeCommand,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfPrototype,
  type CreateRequestOfPrototype,
  type DtoOfPrototype,
  type DtoOfSummaryOfPrototype,
  type UpdateRequestOfPrototype,
  commands,
} from "@/shared/api/generated/prototypes/commands";
import { ERROR_CODES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/errors";
import {
  ErrorForInvalidApiResponse,
  validateApiResponse,
} from "@/shared/api/validation-of-api-response";

class ErrorFromPrototypeApi extends ErrorFromCommandApi<CommandErrorOfPrototype> {
  public constructor(error: CommandErrorOfPrototype) {
    super(error, "ErrorFromPrototypeApi");
  }
}

const apiOfPrototype = {
  create: async (request: CreateRequestOfPrototype): Promise<DtoOfSummaryOfPrototype> => {
    const response = await executeCommand({
      command: async () => await commands.createPrototypeForProject(request),
      commandName: "create that prototype",
      createError: (error) => new ErrorFromPrototypeApi(error),
    });

    return validateApiResponse(SCHEMA_OF_SUMMARY_OF_PROTOTYPE, response, "prototype");
  },
  delete: async (
    idOfProject: DtoOfPrototype["idOfProject"],
    idOfPrototype: DtoOfPrototype["id"],
  ): Promise<null> => {
    const response = await executeCommand({
      command: async () => await commands.deletePrototypeOfProject(idOfProject, idOfPrototype),
      commandName: "delete that prototype",
      createError: (error) => new ErrorFromPrototypeApi(error),
    });

    return validateApiResponse(SCHEMA_OF_DELETE_PROTOTYPE_RESPONSE, response, "prototype deletion");
  },
  get: async (
    idOfProject: DtoOfPrototype["idOfProject"],
    idOfPrototype: DtoOfPrototype["id"],
  ): Promise<DtoOfPrototype> => {
    const response = await executeCommand({
      command: async () => await commands.getPrototypeOfProject(idOfProject, idOfPrototype),
      commandName: "load that prototype",
      createError: (error) => new ErrorFromPrototypeApi(error),
    });

    return validateApiResponse(SCHEMA_OF_PROTOTYPE, response, "prototype");
  },
  list: async (idOfProject: DtoOfPrototype["idOfProject"]): Promise<DtoOfSummaryOfPrototype[]> => {
    const response = await executeCommand({
      command: async () => await commands.listPrototypesOfProject(idOfProject),
      commandName: "load prototypes",
      createError: (error) => new ErrorFromPrototypeApi(error),
    });

    return validateApiResponse(SCHEMA_OF_PROTOTYPE_LIST, response, "prototype list");
  },
  update: async (request: UpdateRequestOfPrototype): Promise<DtoOfSummaryOfPrototype> => {
    const response = await executeCommand({
      command: async () => await commands.updatePrototypeOfProject(request),
      commandName: "update that prototype",
      createError: (error) => new ErrorFromPrototypeApi(error),
    });

    return validateApiResponse(SCHEMA_OF_SUMMARY_OF_PROTOTYPE, response, "prototype");
  },
};

const isNotFoundErrorOfPrototype = (error: unknown): boolean =>
  error instanceof ErrorFromPrototypeApi &&
  (error.code === ERROR_CODES_OF_PROTOTYPE.prototypeNotFound ||
    error.code === ERROR_CODES_OF_PROTOTYPE.invalidIdOfPrototype ||
    error.code === ERROR_CODES_OF_PROTOTYPE.projectNotFound ||
    error.code === ERROR_CODES_OF_PROTOTYPE.invalidIdOfProject);

const isLoadErrorOfPrototype = (error: unknown): boolean =>
  error instanceof ErrorFromPrototypeApi ||
  error instanceof ErrorFromCommandTransport ||
  error instanceof ErrorForInvalidApiResponse ||
  error instanceof ErrorForInvalidCommandResponse;

export {
  ErrorFromPrototypeApi,
  apiOfPrototype,
  isLoadErrorOfPrototype,
  isNotFoundErrorOfPrototype,
};
