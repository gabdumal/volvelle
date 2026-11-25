import {
  SCHEMA_OF_DELETE_PROJECT_RESPONSE,
  SCHEMA_OF_PROJECT,
  SCHEMA_OF_PROJECT_LIST,
} from "@/features/projects/api/project.schemas";
import {
  CommandApiError,
  CommandTransportError,
  InvalidCommandErrorResponse,
  executeCommand,
} from "@/shared/api/command-api";
import {
  type CommandErrorOfProject,
  type CreateRequestOfProject,
  type DtoOfProject,
  type DtoOfSummaryOfProject,
  type UpdateRequestOfProject,
  commands,
} from "@/shared/api/generated/projects/commands";
import { ERROR_CODES_OF_PROJECT } from "@/shared/api/generated/projects/errors";
import { InvalidApiResponseError, validateApiResponse } from "@/shared/api/validate-api-response";
import { DevelopmentQueryError } from "@/shared/lib/development/query-state";

class ApiErrorOfProject extends CommandApiError<CommandErrorOfProject> {
  public constructor(error: CommandErrorOfProject) {
    super(error, "ApiErrorOfProject");
  }
}

const apiOfProject = {
  create: async (request: CreateRequestOfProject): Promise<DtoOfProject> => {
    const response = await executeCommand({
      command: async () => await commands.projectsCreate(request),
      commandName: "create that project",
      createError: (error) => new ApiErrorOfProject(error),
    });

    return validateApiResponse(SCHEMA_OF_PROJECT, response, "project");
  },
  delete: async (id: DtoOfProject["id"]): Promise<null> => {
    const response = await executeCommand({
      command: async () => await commands.projectsDelete(id),
      commandName: "delete that project",
      createError: (error) => new ApiErrorOfProject(error),
    });

    return validateApiResponse(SCHEMA_OF_DELETE_PROJECT_RESPONSE, response, "project deletion");
  },
  get: async (id: DtoOfProject["id"]): Promise<DtoOfProject> => {
    const response = await executeCommand({
      command: async () => await commands.projectsGet(id),
      commandName: "load that project",
      createError: (error) => new ApiErrorOfProject(error),
    });

    return validateApiResponse(SCHEMA_OF_PROJECT, response, "project");
  },
  list: async (): Promise<DtoOfSummaryOfProject[]> => {
    const response = await executeCommand({
      command: commands.projectsList,
      commandName: "load projects",
      createError: (error) => new ApiErrorOfProject(error),
    });

    return validateApiResponse(SCHEMA_OF_PROJECT_LIST, response, "project list");
  },
  update: async (request: UpdateRequestOfProject): Promise<DtoOfProject> => {
    const response = await executeCommand({
      command: async () => await commands.projectsUpdate(request),
      commandName: "update that project",
      createError: (error) => new ApiErrorOfProject(error),
    });

    return validateApiResponse(SCHEMA_OF_PROJECT, response, "project");
  },
};

const isNotFoundErrorOfProject = (error: unknown): boolean =>
  error instanceof ApiErrorOfProject &&
  (error.code === ERROR_CODES_OF_PROJECT.projectWasNotFound ||
    error.code === ERROR_CODES_OF_PROJECT.projectIdIsInvalid);

const isLoadErrorOfProject = (error: unknown): boolean =>
  error instanceof ApiErrorOfProject ||
  error instanceof CommandTransportError ||
  error instanceof InvalidApiResponseError ||
  error instanceof InvalidCommandErrorResponse ||
  error instanceof DevelopmentQueryError;

export { ApiErrorOfProject, apiOfProject, isLoadErrorOfProject, isNotFoundErrorOfProject };
