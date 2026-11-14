import {
  type CommandErrorOfProject,
  commands,
  type CreateRequestOfProject,
  type DtoOfProject,
  type UpdateRequestOfProject,
} from "@/shared/api/tauri";

type CommandResultOfProject<T> =
  { data: T; status: "ok" } | { error: CommandErrorOfProject; status: "error" };

/**
 * A domain/application error returned by a Project Tauri command.
 *
 * Framework-level IPC failures (for example, a command registration problem)
 * are not converted into this class; those remain ordinary rejected promises.
 */
class ApiErrorOfProject extends Error {
  public readonly code: CommandErrorOfProject["code"];

  public readonly field: CommandErrorOfProject["field"];

  public constructor(error: CommandErrorOfProject) {
    super(error.message);

    this.name = "ApiErrorOfProject";
    this.code = error.code;
    this.field = error.field;
  }
}

const unwrapCommandResult = <T>(result: CommandResultOfProject<T>): T => {
  if (result.status === "error") {
    throw new ApiErrorOfProject(result.error);
  }

  return result.data;
};

/**
 * Typed frontend access to the Project Tauri commands.
 *
 * Keep direct `commands.*` calls inside this module so React components and
 * hooks don't depend on the IPC implementation.
 */
const isNotFoundErrorOfProject = (error: unknown): boolean =>
  error instanceof ApiErrorOfProject &&
  (error.code === "PROJECT_NOT_FOUND" ||
    error.code === "INVALID_ID_OF_PROJECT");

const apiOfProject = {
  create: async (request: CreateRequestOfProject): Promise<DtoOfProject> =>
    unwrapCommandResult(await commands.projectsCreate(request)),

  delete: async (id: string): Promise<void> => {
    unwrapCommandResult(await commands.projectsDelete(id));
  },

  get: async (id: string): Promise<DtoOfProject> =>
    unwrapCommandResult(await commands.projectsGet(id)),

  list: async (): Promise<DtoOfProject[]> =>
    unwrapCommandResult(await commands.projectsList()),

  update: async (request: UpdateRequestOfProject): Promise<DtoOfProject> =>
    unwrapCommandResult(await commands.projectsUpdate(request)),
};

export { ApiErrorOfProject, apiOfProject, isNotFoundErrorOfProject };
