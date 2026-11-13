import {
  commands,
  type CreateProjectRequest,
  type ProjectCommandError,
  type ProjectDto,
  type UpdateProjectRequest,
} from "@/shared/api/tauri";

type CommandResult<T> =
  { data: T; status: "ok" } | { error: ProjectCommandError; status: "error" };

/**
 * A domain/application error returned by a Project Tauri command.
 *
 * Framework-level IPC failures (for example, a command registration problem)
 * are not converted into this class; those remain ordinary rejected promises.
 */
class ProjectApiError extends Error {
  public readonly code: ProjectCommandError["code"];

  public readonly field: ProjectCommandError["field"];

  public constructor(error: ProjectCommandError) {
    super(error.message);

    this.name = "ProjectApiError";
    this.code = error.code;
    this.field = error.field;
  }
}

const unwrapCommandResult = <T>(result: CommandResult<T>): T => {
  if (result.status === "error") {
    throw new ProjectApiError(result.error);
  }

  return result.data;
};

/**
 * Typed frontend access to the Project Tauri commands.
 *
 * Keep direct `commands.*` calls inside this module so React components and
 * hooks don't depend on the IPC implementation.
 */
const isProjectNotFoundError = (error: unknown): boolean =>
  error instanceof ProjectApiError &&
  (error.code === "PROJECT_NOT_FOUND" ||
    error.code === "INVALID_ID_OF_PROJECT");

const projectsApi = {
  create: async (request: CreateProjectRequest): Promise<ProjectDto> =>
    unwrapCommandResult(await commands.projectsCreate(request)),

  delete: async (id: string): Promise<void> => {
    unwrapCommandResult(await commands.projectsDelete(id));
  },

  get: async (id: string): Promise<ProjectDto> =>
    unwrapCommandResult(await commands.projectsGet(id)),

  list: async (): Promise<ProjectDto[]> =>
    unwrapCommandResult(await commands.projectsList()),

  update: async (request: UpdateProjectRequest): Promise<ProjectDto> =>
    unwrapCommandResult(await commands.projectsUpdate(request)),
};

export { isProjectNotFoundError, ProjectApiError, projectsApi };
