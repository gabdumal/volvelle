import { describe, expect, it } from "vite-plus/test";

import {
  ErrorFromProjectApi,
  isLoadErrorOfProject,
  isNotFoundErrorOfProject,
} from "@/features/projects/data-access/api-of-project";
import {
  ErrorForInvalidCommandResponse,
  ErrorFromCommandTransport,
} from "@/shared/api/api-for-commands";
import { ERROR_CODES_OF_PROJECT } from "@/shared/api/generated/projects/errors";
import { ErrorForInvalidApiResponse } from "@/shared/api/validation-of-api-response";

const createErrorFromProjectApi = (code: string): ErrorFromProjectApi =>
  new ErrorFromProjectApi({ code, field: null, message: "Project request failed." });

describe("Project resource error classification", () => {
  it("recognizes both project-specific not-found codes", () => {
    expect(
      isNotFoundErrorOfProject(createErrorFromProjectApi(ERROR_CODES_OF_PROJECT.projectNotFound)),
    ).toBe(true);
    expect(
      isNotFoundErrorOfProject(
        createErrorFromProjectApi(ERROR_CODES_OF_PROJECT.invalidIdOfProject),
      ),
    ).toBe(true);
  });

  it("does not classify unrelated project command errors as not-found", () => {
    expect(
      isNotFoundErrorOfProject(createErrorFromProjectApi(ERROR_CODES_OF_PROJECT.storageError)),
    ).toBe(false);
  });

  it("recognizes expected resource load failures", () => {
    expect(
      isLoadErrorOfProject(createErrorFromProjectApi(ERROR_CODES_OF_PROJECT.storageError)),
    ).toBe(true);
    expect(
      isLoadErrorOfProject(new ErrorFromCommandTransport("load that project", new Error())),
    ).toBe(true);
    expect(isLoadErrorOfProject(new ErrorForInvalidApiResponse("project"))).toBe(true);
    expect(isLoadErrorOfProject(new ErrorForInvalidCommandResponse())).toBe(true);
  });

  it("does not disguise unexpected programming errors as loading failures", () => {
    expect(isLoadErrorOfProject(new TypeError("Cannot read properties of undefined"))).toBe(false);
  });
});
