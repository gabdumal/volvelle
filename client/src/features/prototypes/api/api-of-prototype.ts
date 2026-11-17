import {
  CommandApiError,
  createCommandResultUnwrapper,
} from "@/shared/api/command-api";
import {
  type CommandErrorOfPrototype,
  commands,
  type CreateRequestOfPrototype,
  type DtoOfPrototype,
  type DtoOfPrototypeSummary,
  type UpdateRequestOfPrototype,
} from "@/shared/api/tauri";

class ApiErrorOfPrototype extends CommandApiError<CommandErrorOfPrototype> {
  public constructor(error: CommandErrorOfPrototype) {
    super(error, "ApiErrorOfPrototype");
  }
}

const unwrapPrototypeCommandResult = createCommandResultUnwrapper(
  (error: CommandErrorOfPrototype) => new ApiErrorOfPrototype(error),
);

const apiOfPrototype = {
  create: async (request: CreateRequestOfPrototype): Promise<DtoOfPrototype> =>
    unwrapPrototypeCommandResult(await commands.prototypesCreate(request)),

  delete: async (idOfPrototype: string): Promise<void> => {
    unwrapPrototypeCommandResult(
      await commands.prototypesDelete(idOfPrototype),
    );
  },

  get: async (idOfPrototype: string): Promise<DtoOfPrototype> =>
    unwrapPrototypeCommandResult(await commands.prototypesGet(idOfPrototype)),

  list: async (idOfProject: string): Promise<DtoOfPrototypeSummary[]> =>
    unwrapPrototypeCommandResult(await commands.prototypesList(idOfProject)),

  update: async (request: UpdateRequestOfPrototype): Promise<DtoOfPrototype> =>
    unwrapPrototypeCommandResult(await commands.prototypesUpdate(request)),
};

const isNotFoundErrorOfPrototype = (error: unknown): boolean =>
  error instanceof ApiErrorOfPrototype &&
  (error.code === "PROTOTYPE_NOT_FOUND" ||
    error.code === "INVALID_ID_OF_PROTOTYPE");

const isProjectNotFoundErrorOfPrototype = (error: unknown): boolean =>
  error instanceof ApiErrorOfPrototype &&
  (error.code === "PROJECT_NOT_FOUND" ||
    error.code === "INVALID_ID_OF_PROJECT");

export {
  ApiErrorOfPrototype,
  apiOfPrototype,
  isNotFoundErrorOfPrototype,
  isProjectNotFoundErrorOfPrototype,
};
