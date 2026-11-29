import { describe, expect, it } from "vite-plus/test";

import {
  ApiErrorOfPrototype,
  isLoadErrorOfPrototype,
  isNotFoundErrorOfPrototype,
} from "@/features/prototypes/api/prototype.api";
import { CommandTransportError, InvalidCommandErrorResponse } from "@/shared/api/command-api";
import { ERROR_CODES_OF_PROTOTYPE } from "@/shared/api/generated/prototypes/errors";
import { InvalidApiResponseError } from "@/shared/api/validate-api-response";

const createPrototypeApiError = (code: string): ApiErrorOfPrototype =>
  new ApiErrorOfPrototype({ code, field: null, message: "Prototype request failed." });

describe("Prototype resource error classification", () => {
  it("recognizes prototype and parent-project not-found codes", () => {
    expect(
      isNotFoundErrorOfPrototype(
        createPrototypeApiError(ERROR_CODES_OF_PROTOTYPE.prototypeWasNotFound),
      ),
    ).toBe(true);
    expect(
      isNotFoundErrorOfPrototype(
        createPrototypeApiError(ERROR_CODES_OF_PROTOTYPE.prototypeIdIsInvalid),
      ),
    ).toBe(true);
    expect(
      isNotFoundErrorOfPrototype(
        createPrototypeApiError(ERROR_CODES_OF_PROTOTYPE.projectWasNotFound),
      ),
    ).toBe(true);
    expect(
      isNotFoundErrorOfPrototype(
        createPrototypeApiError(ERROR_CODES_OF_PROTOTYPE.projectIdIsInvalid),
      ),
    ).toBe(true);
  });

  it("does not classify unrelated prototype command errors as not-found", () => {
    expect(
      isNotFoundErrorOfPrototype(createPrototypeApiError(ERROR_CODES_OF_PROTOTYPE.storageError)),
    ).toBe(false);
  });

  it("recognizes expected resource load failures", () => {
    expect(
      isLoadErrorOfPrototype(createPrototypeApiError(ERROR_CODES_OF_PROTOTYPE.storageError)),
    ).toBe(true);
    expect(
      isLoadErrorOfPrototype(new CommandTransportError("load that prototype", new Error())),
    ).toBe(true);
    expect(isLoadErrorOfPrototype(new InvalidApiResponseError("prototype"))).toBe(true);
    expect(isLoadErrorOfPrototype(new InvalidCommandErrorResponse())).toBe(true);
  });

  it("does not disguise unexpected programming errors as loading failures", () => {
    expect(isLoadErrorOfPrototype(new TypeError("Cannot read properties of undefined"))).toBe(
      false,
    );
  });
});
