import {
  type CommandErrorOfPrototype,
  commands,
  type CreateRequestOfPrototype,
  type DtoOfPrototype,
  type DtoOfPrototypeSummary,
  type UpdateRequestOfPrototype,
} from "@/shared/api/tauri";

type CommandResultOfPrototype<T> =
  | { data: T; status: "ok" }
  | { error: CommandErrorOfPrototype; status: "error" };

class ApiErrorOfPrototype extends Error {
  public readonly code: CommandErrorOfPrototype["code"];

  public readonly field: CommandErrorOfPrototype["field"];

  public constructor(error: CommandErrorOfPrototype) {
    super(error.message);

    this.name = "ApiErrorOfPrototype";
    this.code = error.code;
    this.field = error.field;
  }
}

const unwrapCommandResult = <T>(result: CommandResultOfPrototype<T>): T => {
  if (result.status === "error") {
    throw new ApiErrorOfPrototype(result.error);
  }

  return result.data;
};

const apiOfPrototype = {
  create: async (request: CreateRequestOfPrototype): Promise<DtoOfPrototype> =>
    unwrapCommandResult(await commands.prototypesCreate(request)),

  delete: async (idOfPrototype: string): Promise<void> => {
    unwrapCommandResult(await commands.prototypesDelete(idOfPrototype));
  },

  get: async (idOfPrototype: string): Promise<DtoOfPrototype> =>
    unwrapCommandResult(await commands.prototypesGet(idOfPrototype)),

  list: async (idOfProject: string): Promise<DtoOfPrototypeSummary[]> =>
    unwrapCommandResult(await commands.prototypesList(idOfProject)),

  update: async (request: UpdateRequestOfPrototype): Promise<DtoOfPrototype> =>
    unwrapCommandResult(await commands.prototypesUpdate(request)),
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
