import { describe, expect, it } from "vite-plus/test";

import {
  ErrorFromPrototypeApi,
  isNotFoundErrorOfPrototype,
} from "@/features/prototypes/data-access/api-of-prototype";
import { ERROR_CODES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/errors";

const createErrorFromPrototypeApi = (code: string): ErrorFromPrototypeApi =>
  new ErrorFromPrototypeApi({ code, field: null, message: "Prototype request failed." });

describe("Prototype resource error classification", () => {
  it("recognizes prototype and parent-project not-found codes", () => {
    expect(
      isNotFoundErrorOfPrototype(
        createErrorFromPrototypeApi(ERROR_CODES_OF_PROTOTYPE.prototypeNotFound),
      ),
    ).toBe(true);
    expect(
      isNotFoundErrorOfPrototype(
        createErrorFromPrototypeApi(ERROR_CODES_OF_PROTOTYPE.invalidIdOfPrototype),
      ),
    ).toBe(true);
    expect(
      isNotFoundErrorOfPrototype(
        createErrorFromPrototypeApi(ERROR_CODES_OF_PROTOTYPE.projectNotFound),
      ),
    ).toBe(true);
    expect(
      isNotFoundErrorOfPrototype(
        createErrorFromPrototypeApi(ERROR_CODES_OF_PROTOTYPE.invalidIdOfProject),
      ),
    ).toBe(true);
  });

  it("does not classify unrelated prototype command errors as not-found", () => {
    expect(
      isNotFoundErrorOfPrototype(
        createErrorFromPrototypeApi(ERROR_CODES_OF_PROTOTYPE.storageError),
      ),
    ).toBe(false);
  });
});
