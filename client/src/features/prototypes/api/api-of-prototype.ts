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

const isNotFoundTheErrorOfPrototype = (error: unknown): boolean =>
  error instanceof ApiErrorOfPrototype &&
  (error.code === "PROTOTYPE_NOT_FOUND" ||
    error.code === "INVALID_ID_OF_PROTOTYPE");

const isNotFoundTheErrorOfProjectOfPrototype = (error: unknown): boolean =>
  error instanceof ApiErrorOfPrototype &&
  (error.code === "PROJECT_NOT_FOUND" ||
    error.code === "INVALID_ID_OF_PROJECT");

const unwrapCommandResultOfPrototype = createCommandResultUnwrapper(
  (error: CommandErrorOfPrototype) => new ApiErrorOfPrototype(error),
);

const apiOfPrototype = {
  create: async (request: CreateRequestOfPrototype): Promise<DtoOfPrototype> =>
    unwrapCommandResultOfPrototype(await commands.prototypesCreate(request)),

  delete: async (idOfPrototype: string): Promise<void> => {
    unwrapCommandResultOfPrototype(
      await commands.prototypesDelete(idOfPrototype),
    );
  },

  get: async (idOfPrototype: string): Promise<DtoOfPrototype> =>
    unwrapCommandResultOfPrototype(await commands.prototypesGet(idOfPrototype)),

  list: async (idOfProject: string): Promise<DtoOfPrototypeSummary[]> =>
    unwrapCommandResultOfPrototype(await commands.prototypesList(idOfProject)),

  update: async (request: UpdateRequestOfPrototype): Promise<DtoOfPrototype> =>
    unwrapCommandResultOfPrototype(await commands.prototypesUpdate(request)),
};

export {
  ApiErrorOfPrototype,
  apiOfPrototype,
  isNotFoundTheErrorOfPrototype,
  isNotFoundTheErrorOfProjectOfPrototype,
};
