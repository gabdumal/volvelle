import { describe, expect, it } from "vite-plus/test";

import {
  ErrorFromProjectApi,
  isNotFoundErrorOfProject,
} from "@/features/projects/data-access/api-of-project";
import { ERROR_CODES_OF_PROJECT } from "@/shared/api/generated/projects/errors";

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
});
