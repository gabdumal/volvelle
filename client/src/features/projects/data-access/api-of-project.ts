import {
  SCHEMA_OF_DELETE_PROJECT_RESPONSE,
  SCHEMA_OF_PROJECT_DETAILS,
  SCHEMA_OF_PROJECT_LIST,
} from "@/features/projects/data-access/schemas-of-project";
import {
  ErrorFromCommandApi,
  createValidatedCommandExecutor,
  isCommandLoadError,
} from "@/shared/api/api-for-commands";
import {
  type CommandErrorOfProject,
  type ProjectInListOfProjects,
  type RequestToCreateProject,
  type RequestToUpdateProject,
  type ResponseOfProjectDetails,
  commands,
} from "@/shared/api/generated/projects/commands";
import { ERROR_CODES_OF_PROJECT } from "@/shared/api/generated/projects/errors";

class ErrorFromProjectApi extends ErrorFromCommandApi<CommandErrorOfProject> {
  public constructor(error: CommandErrorOfProject) {
    super(error, "ErrorFromProjectApi");
  }
}

const executeProjectCommand = createValidatedCommandExecutor<CommandErrorOfProject>(
  "projects",
  (error) => new ErrorFromProjectApi(error),
);

const apiOfProject = {
  create: async (request: RequestToCreateProject): Promise<ResponseOfProjectDetails> =>
    await executeProjectCommand({
      command: async () => await commands.createProject(request),
      commandIdentifier: "create_project",
      commandName: "create that project",
      nameOfResource: "project details",
      schema: SCHEMA_OF_PROJECT_DETAILS,
    }),
  delete: async (id: ResponseOfProjectDetails["id"]): Promise<null> =>
    await executeProjectCommand({
      command: async () => await commands.deleteProject(id),
      commandIdentifier: "delete_project",
      commandName: "delete that project",
      nameOfResource: "project deletion",
      schema: SCHEMA_OF_DELETE_PROJECT_RESPONSE,
    }),
  get: async (id: ResponseOfProjectDetails["id"]): Promise<ResponseOfProjectDetails> =>
    await executeProjectCommand({
      command: async () => await commands.getProject(id),
      commandIdentifier: "get_project",
      commandName: "load that project",
      nameOfResource: "project details",
      schema: SCHEMA_OF_PROJECT_DETAILS,
    }),
  list: async (): Promise<ProjectInListOfProjects[]> =>
    await executeProjectCommand({
      command: commands.listProjects,
      commandIdentifier: "list_projects",
      commandName: "load projects",
      nameOfResource: "project list",
      schema: SCHEMA_OF_PROJECT_LIST,
    }),
  update: async (request: RequestToUpdateProject): Promise<ResponseOfProjectDetails> =>
    await executeProjectCommand({
      command: async () => await commands.updateProject(request),
      commandIdentifier: "update_project",
      commandName: "update that project",
      nameOfResource: "project details",
      schema: SCHEMA_OF_PROJECT_DETAILS,
    }),
};

const isNotFoundErrorOfProject = (error: unknown): boolean =>
  error instanceof ErrorFromProjectApi &&
  (error.code === ERROR_CODES_OF_PROJECT.projectNotFound ||
    error.code === ERROR_CODES_OF_PROJECT.invalidIdOfProject);

const isLoadErrorOfProject = isCommandLoadError;

export { ErrorFromProjectApi, apiOfProject, isLoadErrorOfProject, isNotFoundErrorOfProject };
