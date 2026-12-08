import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ZodError } from "zod";

import {
  ErrorForInvalidCommandResponse,
  ErrorFromCommandApi,
  ErrorFromCommandTransport,
  executeCommand,
  isCommandLoadError,
  isErrorFromTauriCommand,
} from "@/shared/api/api-for-commands";
import { ErrorForInvalidApiResponse } from "@/shared/api/validation-of-api-response";
import { mockConsoleError } from "@/test/mock-console-error";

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
const COMMAND_IDENTIFIER = "list_test_resources";
const FEATURE_NAME = "test-resources";
const NAME_OF_RESOURCE = "test resource list";
const VALUE_OF_INVALID_NUMBER = 42;
const ERROR_OF_COMMAND: ErrorFromTestCommand = {
  code: "PROJECT_NOT_FOUND",
  field: null,
  message: "The resource was not found.",
};

const createError = (error: ErrorFromTestCommand): Error => new ErrorFromTestApi(error);

const COUNT_OF_EXPECTED_ERROR_LOGS = 1;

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
      new ErrorForInvalidApiResponse("test resource", new ZodError([])),
      new ErrorForInvalidCommandResponse("invalid payload"),
    ];

    for (const error of errors) {
      expect(isCommandLoadError(error)).toBe(true);
    }

    expect(isCommandLoadError(new TypeError("Unexpected programming error."))).toBe(false);
  });
});

describe("executeCommand", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns data from a successful command", async () => {
    const command = vi.fn(
      async () => await Promise.resolve({ data: "resource data", status: "ok" as const }),
    );

    await expect(
      executeCommand({
        command,
        commandIdentifier: COMMAND_IDENTIFIER,
        commandName: NAME_OF_COMMAND,
        createError,
        feature: FEATURE_NAME,
        nameOfResource: NAME_OF_RESOURCE,
      }),
    ).resolves.toBe("resource data");
  });

  it("preserves typed application errors without logging expected rejections", async () => {
    const command = vi.fn(
      async () => await Promise.resolve({ error: ERROR_OF_COMMAND, status: "error" as const }),
    );
    const { loggedCalls } = mockConsoleError();

    await expect(
      executeCommand({
        command,
        commandIdentifier: COMMAND_IDENTIFIER,
        commandName: NAME_OF_COMMAND,
        createError,
        feature: FEATURE_NAME,
        nameOfResource: NAME_OF_RESOURCE,
      }),
    ).rejects.toBeInstanceOf(ErrorFromTestApi);
    expect(loggedCalls).toEqual([]);
  });

  it("reports operational backend failures with the command context", async () => {
    const command = vi.fn(
      async () =>
        await Promise.resolve({
          error: {
            code: "STORAGE_ERROR",
            field: null,
            message: "The resource could not be saved.",
          },
          status: "error" as const,
        }),
    );
    const { errorLogger, loggedCalls } = mockConsoleError();

    await expect(
      executeCommand({
        command,
        commandIdentifier: COMMAND_IDENTIFIER,
        commandName: NAME_OF_COMMAND,
        createError,
        feature: FEATURE_NAME,
        nameOfResource: NAME_OF_RESOURCE,
      }),
    ).rejects.toBeInstanceOf(ErrorFromTestApi);

    expect(loggedCalls).toHaveLength(COUNT_OF_EXPECTED_ERROR_LOGS);
    expect(errorLogger).toHaveBeenCalledWith(
      "[Volvelle] Unexpected application failure",
      expect.objectContaining({
        backendErrorCode: "STORAGE_ERROR",
        backendErrorField: null,
        boundary: "tauri-command",
        commandIdentifier: COMMAND_IDENTIFIER,
        feature: FEATURE_NAME,
        operation: NAME_OF_COMMAND,
        resource: NAME_OF_RESOURCE,
      }),
      expect.any(Error),
    );
  });

  it("wraps transport failures without exposing the original error as the message", async () => {
    const originalError = new Error("IPC transport details");
    const command = vi.fn(async () => await Promise.reject(originalError));
    const { errorLogger, loggedCalls } = mockConsoleError();

    await expect(
      executeCommand({
        command,
        commandIdentifier: COMMAND_IDENTIFIER,
        commandName: NAME_OF_COMMAND,
        createError,
        feature: FEATURE_NAME,
        nameOfResource: NAME_OF_RESOURCE,
      }),
    ).rejects.toMatchObject({
      message: "Unable to load test resources. Check the application status and try again.",
      name: "ErrorFromCommandTransport",
      originalError,
    });
    expect(loggedCalls).toHaveLength(COUNT_OF_EXPECTED_ERROR_LOGS);
    expect(errorLogger).toHaveBeenCalledWith(
      "[Volvelle] Unexpected application failure",
      expect.objectContaining({
        boundary: "tauri-command",
        commandIdentifier: COMMAND_IDENTIFIER,
        feature: FEATURE_NAME,
        operation: NAME_OF_COMMAND,
        resource: NAME_OF_RESOURCE,
      }),
      expect.objectContaining({ cause: originalError }),
    );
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
      executeCommand({
        command,
        commandIdentifier: COMMAND_IDENTIFIER,
        commandName: NAME_OF_COMMAND,
        createError: failingCreateError,
        feature: FEATURE_NAME,
        nameOfResource: NAME_OF_RESOURCE,
      }),
    ).rejects.toBe(interpretationError);
  });

  it("exports the shared transport error as a distinct error type", () => {
    expect(new ErrorFromCommandTransport(NAME_OF_COMMAND, new Error())).toBeInstanceOf(Error);
  });
});
