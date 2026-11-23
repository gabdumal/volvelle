import type {
  CreateRequestOfProject,
  UpdateRequestOfProject,
} from "@/shared/api/generated/client_lib/features/projects/interface/dto";
import type { CommandErrorOfProject } from "@/shared/api/generated/client_lib/features/projects/interface/errors";

import { adapterOfProject } from "@/features/projects/project.adapter";
import { CommandApiError, unwrapCommandResult } from "@/shared/api/command-api";
import { COMMAND_ERROR_CODES_OF_PROJECT, commands } from "@/shared/api/generated";

class ApiErrorOfProject extends CommandApiError<CommandErrorOfProject> {
  public constructor(error: CommandErrorOfProject) {
    super(error, "ApiErrorOfProject");
  }
}

const apiOfProject = {
  create: async (request: CreateRequestOfProject) =>
    adapterOfProject.fromDto(
      unwrapCommandResult(
        await commands.projectsCreate(request),
        (error) => new ApiErrorOfProject(error),
      ),
    ),
  delete: async (id: string) => {
    unwrapCommandResult(await commands.projectsDelete(id), (error) => new ApiErrorOfProject(error));
  },
  get: async (id: string) =>
    adapterOfProject.fromDto(
      unwrapCommandResult(await commands.projectsGet(id), (error) => new ApiErrorOfProject(error)),
    ),
  list: async () =>
    unwrapCommandResult(await commands.projectsList(), (error) => new ApiErrorOfProject(error)).map(
      (dto) => adapterOfProject.fromDto(dto),
    ),
  update: async (request: UpdateRequestOfProject) =>
    adapterOfProject.fromDto(
      unwrapCommandResult(
        await commands.projectsUpdate(request),
        (error) => new ApiErrorOfProject(error),
      ),
    ),
};

const NOT_FOUND_ERROR_CODES_OF_PROJECT: ReadonlySet<string> = new Set([
  COMMAND_ERROR_CODES_OF_PROJECT.PROJECT_NOT_FOUND,
  COMMAND_ERROR_CODES_OF_PROJECT.INVALID_ID_OF_PROJECT,
]);

const isNotFoundErrorOfProject = (error: unknown): boolean => {
  if (!(error instanceof ApiErrorOfProject)) {
    return false;
  }

  return NOT_FOUND_ERROR_CODES_OF_PROJECT.has(error.code);
};

export { ApiErrorOfProject, apiOfProject, isNotFoundErrorOfProject };
