import {
  SCHEMA_OF_DELETE_PROTOTYPE_RESPONSE,
  SCHEMA_OF_PROTOTYPE_CREATION,
  SCHEMA_OF_PROTOTYPE_DETAILS,
  SCHEMA_OF_PROTOTYPE_LIST,
  SCHEMA_OF_PROTOTYPE_LIST_ITEM,
} from "@/features/prototypes/data-access/schemas-of-prototype";
import {
  ErrorFromCommandApi,
  createValidatedCommandExecutor,
  isCommandLoadError,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfPrototype,
  type PrototypeInProjectList,
  type RequestToCreatePrototype,
  type RequestToUpdatePrototype,
  type ResponseOfPrototypeCreation,
  type ResponseOfPrototypeDetails,
  commands,
} from "@/shared/api/generated/prototypes/commands";
import { ERROR_CODES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/errors";

class ErrorFromPrototypeApi extends ErrorFromCommandApi<CommandErrorOfPrototype> {
  public constructor(error: CommandErrorOfPrototype) {
    super(error, "ErrorFromPrototypeApi");
  }
}

const executePrototypeCommand = createValidatedCommandExecutor<CommandErrorOfPrototype>(
  "prototypes",
  (error) => new ErrorFromPrototypeApi(error),
);

const apiOfPrototype = {
  create: async (request: RequestToCreatePrototype): Promise<ResponseOfPrototypeCreation> =>
    await executePrototypeCommand({
      command: async () => await commands.createPrototypeInProject(request),
      commandIdentifier: "create_prototype_in_project",
      commandName: "create that prototype",
      nameOfResource: "prototype creation",
      schema: SCHEMA_OF_PROTOTYPE_CREATION,
    }),
  delete: async (idOfProject: string, idOfPrototype: string): Promise<null> =>
    await executePrototypeCommand({
      command: async () => await commands.deletePrototypeInProject(idOfProject, idOfPrototype),
      commandIdentifier: "delete_prototype_in_project",
      commandName: "delete that prototype",
      nameOfResource: "prototype deletion",
      schema: SCHEMA_OF_DELETE_PROTOTYPE_RESPONSE,
    }),
  get: async (idOfProject: string, idOfPrototype: string): Promise<ResponseOfPrototypeDetails> =>
    await executePrototypeCommand({
      command: async () => await commands.getPrototypeInProject(idOfProject, idOfPrototype),
      commandIdentifier: "get_prototype_in_project",
      commandName: "load that prototype",
      nameOfResource: "prototype details",
      schema: SCHEMA_OF_PROTOTYPE_DETAILS,
    }),
  list: async (idOfProject: string): Promise<PrototypeInProjectList[]> =>
    await executePrototypeCommand({
      command: async () => await commands.listPrototypesInProject(idOfProject),
      commandIdentifier: "list_prototypes_in_project",
      commandName: "load prototypes",
      nameOfResource: "prototype list",
      schema: SCHEMA_OF_PROTOTYPE_LIST,
    }),
  update: async (request: RequestToUpdatePrototype): Promise<PrototypeInProjectList> =>
    await executePrototypeCommand({
      command: async () => await commands.updatePrototypeInProject(request),
      commandIdentifier: "update_prototype_in_project",
      commandName: "update that prototype",
      nameOfResource: "prototype list item",
      schema: SCHEMA_OF_PROTOTYPE_LIST_ITEM,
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
