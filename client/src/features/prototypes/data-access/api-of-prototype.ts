import {
  SCHEMA_OF_DELETE_PROTOTYPE_RESPONSE,
  SCHEMA_OF_PROTOTYPE,
  SCHEMA_OF_PROTOTYPE_LIST,
  SCHEMA_OF_SUMMARY_OF_PROTOTYPE,
} from "@/features/prototypes/data-access/schemas-of-prototype";
import {
  ErrorFromCommandApi,
  createValidatedCommandExecutor,
  isCommandLoadError,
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

class ErrorFromPrototypeApi extends ErrorFromCommandApi<CommandErrorOfPrototype> {
  public constructor(error: CommandErrorOfPrototype) {
    super(error, "ErrorFromPrototypeApi");
  }
}

const executePrototypeCommand = createValidatedCommandExecutor<CommandErrorOfPrototype>(
  (error) => new ErrorFromPrototypeApi(error),
);

const apiOfPrototype = {
  create: async (request: CreateRequestOfPrototype): Promise<DtoOfSummaryOfPrototype> =>
    await executePrototypeCommand({
      command: async () => await commands.createPrototypeForProject(request),
      commandName: "create that prototype",
      nameOfResource: "prototype",
      schema: SCHEMA_OF_SUMMARY_OF_PROTOTYPE,
    }),
  delete: async (
    idOfProject: DtoOfPrototype["idOfProject"],
    idOfPrototype: DtoOfPrototype["id"],
  ): Promise<null> =>
    await executePrototypeCommand({
      command: async () => await commands.deletePrototypeOfProject(idOfProject, idOfPrototype),
      commandName: "delete that prototype",
      nameOfResource: "prototype deletion",
      schema: SCHEMA_OF_DELETE_PROTOTYPE_RESPONSE,
    }),
  get: async (
    idOfProject: DtoOfPrototype["idOfProject"],
    idOfPrototype: DtoOfPrototype["id"],
  ): Promise<DtoOfPrototype> =>
    await executePrototypeCommand({
      command: async () => await commands.getPrototypeOfProject(idOfProject, idOfPrototype),
      commandName: "load that prototype",
      nameOfResource: "prototype",
      schema: SCHEMA_OF_PROTOTYPE,
    }),
  list: async (idOfProject: DtoOfPrototype["idOfProject"]): Promise<DtoOfSummaryOfPrototype[]> =>
    await executePrototypeCommand({
      command: async () => await commands.listPrototypesOfProject(idOfProject),
      commandName: "load prototypes",
      nameOfResource: "prototype list",
      schema: SCHEMA_OF_PROTOTYPE_LIST,
    }),
  update: async (request: UpdateRequestOfPrototype): Promise<DtoOfSummaryOfPrototype> =>
    await executePrototypeCommand({
      command: async () => await commands.updatePrototypeOfProject(request),
      commandName: "update that prototype",
      nameOfResource: "prototype",
      schema: SCHEMA_OF_SUMMARY_OF_PROTOTYPE,
    }),
};

const isNotFoundErrorOfPrototype = (error: unknown): boolean =>
  error instanceof ErrorFromPrototypeApi &&
  (error.code === ERROR_CODES_OF_PROTOTYPE.prototypeNotFound ||
    error.code === ERROR_CODES_OF_PROTOTYPE.invalidIdOfPrototype ||
    error.code === ERROR_CODES_OF_PROTOTYPE.projectNotFound ||
    error.code === ERROR_CODES_OF_PROTOTYPE.invalidIdOfProject);

const isLoadErrorOfPrototype = isCommandLoadError;

export {
  ErrorFromPrototypeApi,
  apiOfPrototype,
  isLoadErrorOfPrototype,
  isNotFoundErrorOfPrototype,
};
