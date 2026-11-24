import { CommandApiError, unwrapCommandResult } from "@/shared/api/command-api";
import {
  type CommandErrorOfProject,
  type DtoOfSummaryOfProject,
  commands,
} from "@/shared/api/generated/projects/commands";

class ApiErrorOfProject extends CommandApiError<CommandErrorOfProject> {
  public constructor(error: CommandErrorOfProject) {
    super(error, "ApiErrorOfProject");
  }
}

const apiOfProject = {
  list: async (): Promise<DtoOfSummaryOfProject[]> =>
    unwrapCommandResult(await commands.projectsList(), (error) => new ApiErrorOfProject(error)),
};

export { ApiErrorOfProject, apiOfProject };
