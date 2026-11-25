import { CommandApiError, unwrapCommandResult } from "@/shared/api/command-api";
import {
  type CommandErrorOfProject,
  type CreateRequestOfProject,
  type DtoOfProject,
  type DtoOfSummaryOfProject,
  type UpdateRequestOfProject,
  commands,
} from "@/shared/api/generated/projects/commands";
import { ERROR_CODES_OF_PROJECT } from "@/shared/api/generated/projects/errors";

class ApiErrorOfProject extends CommandApiError<CommandErrorOfProject> {
  public constructor(error: CommandErrorOfProject) {
    super(error, "ApiErrorOfProject");
  }
}

const apiOfProject = {
  create: async (request: CreateRequestOfProject): Promise<DtoOfProject> =>
    unwrapCommandResult(
      await commands.projectsCreate(request),
      (error) => new ApiErrorOfProject(error),
    ),
  delete: async (id: DtoOfProject["id"]): Promise<null> =>
    unwrapCommandResult(await commands.projectsDelete(id), (error) => new ApiErrorOfProject(error)),
  get: async (id: DtoOfProject["id"]): Promise<DtoOfProject> =>
    unwrapCommandResult(await commands.projectsGet(id), (error) => new ApiErrorOfProject(error)),
  list: async (): Promise<DtoOfSummaryOfProject[]> =>
    unwrapCommandResult(await commands.projectsList(), (error) => new ApiErrorOfProject(error)),
  update: async (request: UpdateRequestOfProject): Promise<DtoOfProject> =>
    unwrapCommandResult(
      await commands.projectsUpdate(request),
      (error) => new ApiErrorOfProject(error),
    ),
};

const isNotFoundErrorOfProject = (error: unknown): boolean =>
  error instanceof ApiErrorOfProject &&
  (error.code === ERROR_CODES_OF_PROJECT.projectWasNotFound ||
    error.code === ERROR_CODES_OF_PROJECT.projectIdIsInvalid);

export { ApiErrorOfProject, apiOfProject, isNotFoundErrorOfProject };
