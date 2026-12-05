import { describe, expect, it, vi } from "vite-plus/test";

import {
  ErrorForInvalidCommandResponse,
  ErrorFromCommandApi,
  ErrorFromCommandTransport,
  executeCommand,
  isCommandLoadError,
  isErrorFromTauriCommand,
} from "@/shared/api/api-for-commands";
import { ErrorForInvalidApiResponse } from "@/shared/api/validation-of-api-response";

interface ErrorFromTestCommand {
  code: string;
  field: null | string;
  message: string;
}

class ErrorFromTestApi extends ErrorFromCommandApi<ErrorFromTestCommand> {
  public constructor(error: ErrorFromTestCommand) {
    super(error, "ErrorFromTestApi");
  }
}

const NAME_OF_COMMAND = "load test resources";
const VALUE_OF_INVALID_NUMBER = 42;
const ERROR_OF_COMMAND: ErrorFromTestCommand = {
  code: "RESOURCE_NOT_FOUND",
  field: null,
  message: "The resource was not found.",
};

const createError = (error: ErrorFromTestCommand): Error => new ErrorFromTestApi(error);

describe("isErrorFromTauriCommand", () => {
  it("accepts a complete typed command error", () => {
    expect(isErrorFromTauriCommand(ERROR_OF_COMMAND)).toBe(true);
  });

  it("accepts an omitted optional field", () => {
    expect(isErrorFromTauriCommand({ code: "RESOURCE_FAILED", message: "Request failed." })).toBe(
      true,
    );
  });

  it("rejects malformed command error payloads", () => {
    expect(
      isErrorFromTauriCommand({ code: VALUE_OF_INVALID_NUMBER, message: "Request failed." }),
    ).toBe(false);
    expect(
      isErrorFromTauriCommand({ code: "RESOURCE_FAILED", message: VALUE_OF_INVALID_NUMBER }),
    ).toBe(false);
    expect(
      isErrorFromTauriCommand({
        code: "RESOURCE_FAILED",
        field: VALUE_OF_INVALID_NUMBER,
        message: "Request failed.",
      }),
    ).toBe(false);
  });
});

describe("isCommandLoadError", () => {
  it("recognizes command, transport, and response-validation failures", () => {
    const errors = [
      new ErrorFromTestApi(ERROR_OF_COMMAND),
      new ErrorFromCommandTransport(NAME_OF_COMMAND, new Error("Transport failed.")),
      new ErrorForInvalidApiResponse("test resource"),
      new ErrorForInvalidCommandResponse(),
    ];

    for (const error of errors) {
      expect(isCommandLoadError(error)).toBe(true);
    }

    expect(isCommandLoadError(new TypeError("Unexpected programming error."))).toBe(false);
  });
});

describe("executeCommand", () => {
  it("returns data from a successful command", async () => {
    const command = vi.fn(
      async () => await Promise.resolve({ data: "resource data", status: "ok" as const }),
    );

    await expect(
      executeCommand({ command, commandName: NAME_OF_COMMAND, createError }),
    ).resolves.toBe("resource data");
  });

  it("preserves typed application errors returned by a command", async () => {
    const command = vi.fn(
      async () => await Promise.resolve({ error: ERROR_OF_COMMAND, status: "error" as const }),
    );

    await expect(
      executeCommand({ command, commandName: NAME_OF_COMMAND, createError }),
    ).rejects.toBeInstanceOf(ErrorFromTestApi);
  });

  it("wraps command transport failures without exposing the original error as the message", async () => {
    const originalError = new Error("IPC transport details");
    const command = vi.fn(async () => await Promise.reject(originalError));

    await expect(
      executeCommand({ command, commandName: NAME_OF_COMMAND, createError }),
    ).rejects.toMatchObject({
      message: "Unable to load test resources. Check the application status and try again.",
      name: "ErrorFromCommandTransport",
      originalError,
    });
  });

  it("does not reclassify errors thrown while interpreting a typed command result", async () => {
    const interpretationError = new Error("Unexpected command error mapper failure");
    const command = vi.fn(
      async () => await Promise.resolve({ error: ERROR_OF_COMMAND, status: "error" as const }),
    );
    const failingCreateError = () => {
      throw interpretationError;
    };

    await expect(
      executeCommand({ command, commandName: NAME_OF_COMMAND, createError: failingCreateError }),
    ).rejects.toBe(interpretationError);
  });

  it("exports the shared transport error as a distinct error type", () => {
    expect(new ErrorFromCommandTransport(NAME_OF_COMMAND, new Error())).toBeInstanceOf(Error);
  });
});
