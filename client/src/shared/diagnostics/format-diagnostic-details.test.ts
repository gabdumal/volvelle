import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";

import { ErrorForInvalidCommandResponse } from "@/shared/api/error-for-invalid-command-response";
import { ErrorFromCommandApi } from "@/shared/api/error-from-command-api";
import { ErrorFromCommandTransport } from "@/shared/api/error-from-command-transport";
import { ErrorForInvalidApiResponse } from "@/shared/api/validation-of-api-response";
import { getDiagnosticDetails } from "@/shared/diagnostics/format-diagnostic-details";

interface ErrorFromTestCommand {
  code: string;
  field: null | string;
  message: string;
}

class ErrorFromTestApi extends ErrorFromCommandApi<ErrorFromTestCommand> {
  public constructor() {
    super(
      {
        code: "NAME_IS_REQUIRED",
        field: "name",
        message: "A name is required.",
      },
      "ErrorFromTestApi",
    );
  }
}

const SCHEMA_OF_TEST_RESPONSE = z.object({ name: z.string() });
const VALUE_OF_INVALID_NAME = 42;

const getInvalidResponseError = (): ErrorForInvalidApiResponse => {
  const result = SCHEMA_OF_TEST_RESPONSE.safeParse({ name: VALUE_OF_INVALID_NAME });
  if (result.success) {
    throw new Error("The test fixture unexpectedly satisfied the schema.");
  }

  return new ErrorForInvalidApiResponse("test resource", result.error);
};

describe("getDiagnosticDetails", () => {
  it("includes a transport cause without exposing a stack trace", () => {
    const error = new ErrorFromCommandTransport(
      "load projects",
      new TypeError("Command list_projects not found"),
    );

    const details = getDiagnosticDetails(error);

    expect(details).toContain("ErrorFromCommandTransport");
    expect(details).toContain("Underlying cause: TypeError: Command list_projects not found");
    expect(details).not.toContain("at ");
  });

  it("preserves non-Error transport causes while summarizing them for copied details", () => {
    const originalCause = { code: "IPC_FAILURE", metadata: "webview channel closed" };
    const error = new ErrorFromCommandTransport("load projects", originalCause);

    expect(error.cause).toBe(originalCause);
    expect(error.originalError).toBe(originalCause);
    expect(getDiagnosticDetails(error)).toContain(
      "Underlying cause: object with properties: code, metadata",
    );
    expect(getDiagnosticDetails(error)).not.toContain("webview channel closed");
  });

  it("includes backend error codes and field context", () => {
    const details = getDiagnosticDetails(new ErrorFromTestApi());

    expect(details).toContain("Backend error code: NAME_IS_REQUIRED");
    expect(details).toContain("Affected field: name");
  });

  it("includes validation issue paths without serializing the rejected payload", () => {
    const details = getDiagnosticDetails(getInvalidResponseError());

    expect(details).toContain("Response validation issues:");
    expect(details).toContain("name: Invalid input: expected string, received number");
    expect(details).not.toContain("42");
  });

  it("summarizes malformed object responses without exposing their values", () => {
    const error = new ErrorForInvalidCommandResponse({
      privateValue: "do not expose",
      status: "error",
    });
    const details = getDiagnosticDetails(error);

    expect(details).toContain("Received response: object with properties: privateValue, status");
    expect(details).not.toContain("do not expose");
  });

  it("formats a revoked proxy without throwing from error feedback", () => {
    const revocableError = Proxy.revocable({}, {});
    revocableError.revoke();

    expect(getDiagnosticDetails(revocableError.proxy)).toBe("Error: uninspectable object");
  });

  it("includes string command failure responses", () => {
    const details = getDiagnosticDetails(
      new ErrorForInvalidCommandResponse("Command list_projects not found"),
    );

    expect(details).toContain("Received response: Command list_projects not found");
    expect(details).not.toContain("Underlying cause");
  });
});
