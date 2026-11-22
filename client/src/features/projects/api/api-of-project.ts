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

const isNotFoundTheErrorOfProject = (error: unknown): boolean =>
  error instanceof ApiErrorOfProject &&
  (error.code === "PROJECT_NOT_FOUND" ||
    error.code === "INVALID_ID_OF_PROJECT");

const unwrapCommandResultOfProject = createCommandResultUnwrapper(
  (error: CommandErrorOfProject) => new ApiErrorOfProject(error),
);

const apiOfProject = {
  create: async (request: CreateRequestOfProject): Promise<DtoOfProject> =>
    unwrapCommandResultOfProject(await commands.projectsCreate(request)),

  delete: async (id: string): Promise<void> => {
    unwrapCommandResultOfProject(await commands.projectsDelete(id));
  },

  get: async (id: string): Promise<DtoOfProject> =>
    unwrapCommandResultOfProject(await commands.projectsGet(id)),

  list: async (): Promise<DtoOfProject[]> =>
    unwrapCommandResultOfProject(await commands.projectsList()),

  update: async (request: UpdateRequestOfProject): Promise<DtoOfProject> =>
    unwrapCommandResultOfProject(await commands.projectsUpdate(request)),
};

export { ApiErrorOfProject, apiOfProject, isNotFoundTheErrorOfProject };
