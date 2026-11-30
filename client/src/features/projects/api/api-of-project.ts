import {
  SCHEMA_OF_DELETE_PROJECT_RESPONSE,
  SCHEMA_OF_PROJECT,
  SCHEMA_OF_PROJECT_LIST,
} from "@/features/projects/api/schemas-of-project";
import {
  ErrorForInvalidCommandResponse,
  ErrorFromCommandApi,
  ErrorFromCommandTransport,
  executeCommand,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfProject,
  type CreateRequestOfProject,
  type DtoOfProject,
  type DtoOfSummaryOfProject,
  type UpdateRequestOfProject,
  commands,
} from "@/shared/api/generated/projects/commands";
import { ERROR_CODES_OF_PROJECT } from "@/shared/api/generated/projects/errors";
import {
  ErrorForInvalidApiResponse,
  validateApiResponse,
} from "@/shared/api/validation-of-api-response";

class ErrorFromProjectApi extends ErrorFromCommandApi<CommandErrorOfProject> {
  public constructor(error: CommandErrorOfProject) {
    super(error, "ErrorFromProjectApi");
  }
}

const apiOfProject = {
  create: async (request: CreateRequestOfProject): Promise<DtoOfProject> => {
    const response = await executeCommand({
      command: async () => await commands.createProject(request),
      commandName: "create that project",
      createError: (error) => new ErrorFromProjectApi(error),
    });

    return validateApiResponse(SCHEMA_OF_PROJECT, response, "project");
  },
  delete: async (id: DtoOfProject["id"]): Promise<null> => {
    const response = await executeCommand({
      command: async () => await commands.deleteProject(id),
      commandName: "delete that project",
      createError: (error) => new ErrorFromProjectApi(error),
    });

    return validateApiResponse(SCHEMA_OF_DELETE_PROJECT_RESPONSE, response, "project deletion");
  },
  get: async (id: DtoOfProject["id"]): Promise<DtoOfProject> => {
    const response = await executeCommand({
      command: async () => await commands.getProject(id),
      commandName: "load that project",
      createError: (error) => new ErrorFromProjectApi(error),
    });

    return validateApiResponse(SCHEMA_OF_PROJECT, response, "project");
  },
  list: async (): Promise<DtoOfSummaryOfProject[]> => {
    const response = await executeCommand({
      command: commands.listProjects,
      commandName: "load projects",
      createError: (error) => new ErrorFromProjectApi(error),
    });

    return validateApiResponse(SCHEMA_OF_PROJECT_LIST, response, "project list");
  },
  update: async (request: UpdateRequestOfProject): Promise<DtoOfProject> => {
    const response = await executeCommand({
      command: async () => await commands.updateProject(request),
      commandName: "update that project",
      createError: (error) => new ErrorFromProjectApi(error),
    });

    return validateApiResponse(SCHEMA_OF_PROJECT, response, "project");
  },
};

const isNotFoundErrorOfProject = (error: unknown): boolean =>
  error instanceof ErrorFromProjectApi &&
  (error.code === ERROR_CODES_OF_PROJECT.projectNotFound ||
    error.code === ERROR_CODES_OF_PROJECT.invalidIdOfProject);

const isLoadErrorOfProject = (error: unknown): boolean =>
  error instanceof ErrorFromProjectApi ||
  error instanceof ErrorFromCommandTransport ||
  error instanceof ErrorForInvalidApiResponse ||
  error instanceof ErrorForInvalidCommandResponse;

export { ErrorFromProjectApi, apiOfProject, isLoadErrorOfProject, isNotFoundErrorOfProject };
