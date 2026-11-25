import { describe, expect, it } from "vite-plus/test";

import {
  ApiErrorOfProject,
  isLoadErrorOfProject,
  isNotFoundErrorOfProject,
} from "@/features/projects/api/project.api";
import { CommandTransportError, InvalidCommandErrorResponse } from "@/shared/api/command-api";
import { ERROR_CODES_OF_PROJECT } from "@/shared/api/generated/projects/errors";
import { InvalidApiResponseError } from "@/shared/api/validate-api-response";
import { DevelopmentQueryError } from "@/shared/lib/development/query-state";

const createProjectApiError = (code: string): ApiErrorOfProject =>
  new ApiErrorOfProject({ code, field: null, message: "Project request failed." });

describe("Project resource error classification", () => {
  it("recognizes both project-specific not-found codes", () => {
    expect(
      isNotFoundErrorOfProject(createProjectApiError(ERROR_CODES_OF_PROJECT.projectWasNotFound)),
    ).toBe(true);
    expect(
      isNotFoundErrorOfProject(createProjectApiError(ERROR_CODES_OF_PROJECT.projectIdIsInvalid)),
    ).toBe(true);
  });

  it("does not classify unrelated project command errors as not-found", () => {
    expect(
      isNotFoundErrorOfProject(createProjectApiError(ERROR_CODES_OF_PROJECT.storageError)),
    ).toBe(false);
  });

  it("recognizes expected resource load failures", () => {
    expect(isLoadErrorOfProject(createProjectApiError(ERROR_CODES_OF_PROJECT.storageError))).toBe(
      true,
    );
    expect(isLoadErrorOfProject(new CommandTransportError("load that project", new Error()))).toBe(
      true,
    );
    expect(isLoadErrorOfProject(new InvalidApiResponseError("project"))).toBe(true);
    expect(isLoadErrorOfProject(new InvalidCommandErrorResponse())).toBe(true);
    expect(isLoadErrorOfProject(new DevelopmentQueryError("projects:detail"))).toBe(true);
  });

  it("does not disguise unexpected programming errors as loading failures", () => {
    expect(isLoadErrorOfProject(new TypeError("Cannot read properties of undefined"))).toBe(false);
  });
});
