import { describe, expect, it } from "vite-plus/test";

import {
  ErrorFromPrototypeApi,
  isLoadErrorOfPrototype,
  isNotFoundErrorOfPrototype,
} from "@/features/prototypes/data-access/api-of-prototype";
import {
  ErrorForInvalidCommandResponse,
  ErrorFromCommandTransport,
} from "@/shared/api/api-for-commands";
import { ERROR_CODES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/errors";
import { ErrorForInvalidApiResponse } from "@/shared/api/validation-of-api-response";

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

  it("recognizes expected resource load failures", () => {
    expect(
      isLoadErrorOfPrototype(createErrorFromPrototypeApi(ERROR_CODES_OF_PROTOTYPE.storageError)),
    ).toBe(true);
    expect(
      isLoadErrorOfPrototype(new ErrorFromCommandTransport("load that prototype", new Error())),
    ).toBe(true);
    expect(isLoadErrorOfPrototype(new ErrorForInvalidApiResponse("prototype"))).toBe(true);
    expect(isLoadErrorOfPrototype(new ErrorForInvalidCommandResponse())).toBe(true);
  });

  it("does not disguise unexpected programming errors as loading failures", () => {
    expect(isLoadErrorOfPrototype(new TypeError("Cannot read properties of undefined"))).toBe(
      false,
    );
  });
});
