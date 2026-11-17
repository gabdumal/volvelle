import {
  CommandApiError,
  createCommandResultUnwrapper,
} from "@/shared/api/command-api";
import {
  type CommandErrorOfProject,
  commands,
  type CreateRequestOfProject,
  type DtoOfProject,
  type UpdateRequestOfProject,
} from "@/shared/api/tauri";

class ApiErrorOfProject extends CommandApiError<CommandErrorOfProject> {
  public constructor(error: CommandErrorOfProject) {
    super(error, "ApiErrorOfProject");
  }
}

const unwrapProjectCommandResult = createCommandResultUnwrapper(
  (error: CommandErrorOfProject) => new ApiErrorOfProject(error),
);

const isNotFoundErrorOfProject = (error: unknown): boolean =>
  error instanceof ApiErrorOfProject &&
  (error.code === "PROJECT_NOT_FOUND" ||
    error.code === "INVALID_ID_OF_PROJECT");

const apiOfProject = {
  create: async (request: CreateRequestOfProject): Promise<DtoOfProject> =>
    unwrapProjectCommandResult(await commands.projectsCreate(request)),

  delete: async (id: string): Promise<void> => {
    unwrapProjectCommandResult(await commands.projectsDelete(id));
  },

  get: async (id: string): Promise<DtoOfProject> =>
    unwrapProjectCommandResult(await commands.projectsGet(id)),

  list: async (): Promise<DtoOfProject[]> =>
    unwrapProjectCommandResult(await commands.projectsList()),

  update: async (request: UpdateRequestOfProject): Promise<DtoOfProject> =>
    unwrapProjectCommandResult(await commands.projectsUpdate(request)),
};

export { ApiErrorOfProject, apiOfProject, isNotFoundErrorOfProject };
