import { describe, expect, it, vi } from "vite-plus/test";

import {
  CommandApiError,
  CommandTransportError,
  executeCommand,
  isTauriCommandError,
} from "@/shared/api/command-api";

interface TestCommandError {
  code: string;
  field: null | string;
  message: string;
}

class TestApiError extends CommandApiError<TestCommandError> {
  public constructor(error: TestCommandError) {
    super(error, "TestApiError");
  }
}

const COMMAND_NAME = "load test resources";
const INVALID_NUMERIC_VALUE = 42;
const COMMAND_ERROR: TestCommandError = {
  code: "RESOURCE_NOT_FOUND",
  field: null,
  message: "The resource was not found.",
};

const createError = (error: TestCommandError): Error => new TestApiError(error);

describe("isTauriCommandError", () => {
  it("accepts a complete typed command error", () => {
    expect(isTauriCommandError(COMMAND_ERROR)).toBe(true);
  });

  it("accepts an omitted optional field", () => {
    expect(isTauriCommandError({ code: "RESOURCE_FAILED", message: "Request failed." })).toBe(true);
  });

  it("rejects malformed command error payloads", () => {
    expect(isTauriCommandError({ code: INVALID_NUMERIC_VALUE, message: "Request failed." })).toBe(
      false,
    );
    expect(isTauriCommandError({ code: "RESOURCE_FAILED", message: INVALID_NUMERIC_VALUE })).toBe(
      false,
    );
    expect(
      isTauriCommandError({
        code: "RESOURCE_FAILED",
        field: INVALID_NUMERIC_VALUE,
        message: "Request failed.",
      }),
    ).toBe(false);
  });
});

describe("executeCommand", () => {
  it("returns data from a successful command", async () => {
    const command = vi.fn(
      async () => await Promise.resolve({ data: "resource data", status: "ok" as const }),
    );

    await expect(executeCommand({ command, commandName: COMMAND_NAME, createError })).resolves.toBe(
      "resource data",
    );
  });

  it("preserves typed application errors returned by a command", async () => {
    const command = vi.fn(
      async () => await Promise.resolve({ error: COMMAND_ERROR, status: "error" as const }),
    );

    await expect(
      executeCommand({ command, commandName: COMMAND_NAME, createError }),
    ).rejects.toBeInstanceOf(TestApiError);
  });

  it("wraps command transport failures without exposing the original error as the message", async () => {
    const originalError = new Error("IPC transport details");
    const command = vi.fn(async () => await Promise.reject(originalError));

    await expect(
      executeCommand({ command, commandName: COMMAND_NAME, createError }),
    ).rejects.toMatchObject({
      message: "Unable to load test resources. Check the application status and try again.",
      name: "CommandTransportError",
      originalError,
    });
  });

  it("does not reclassify errors thrown while interpreting a typed command result", async () => {
    const interpretationError = new Error("Unexpected command error mapper failure");
    const command = vi.fn(
      async () => await Promise.resolve({ error: COMMAND_ERROR, status: "error" as const }),
    );
    const failingCreateError = () => {
      throw interpretationError;
    };

    await expect(
      executeCommand({ command, commandName: COMMAND_NAME, createError: failingCreateError }),
    ).rejects.toBe(interpretationError);
  });

  it("exports the shared transport error as a distinct error type", () => {
    expect(new CommandTransportError(COMMAND_NAME, new Error())).toBeInstanceOf(Error);
  });
});
