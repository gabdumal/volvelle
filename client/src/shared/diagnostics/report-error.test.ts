import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ErrorForInvalidCommandResponse } from "@/shared/api/error-for-invalid-command-response";
import { ErrorFromCommandApi } from "@/shared/api/error-from-command-api";
import { ErrorFromCommandTransport } from "@/shared/api/error-from-command-transport";
import { reportError } from "@/shared/diagnostics/report-error";
import { mockConsoleError } from "@/test/mock-console-error";

interface ErrorFromTestCommand {
  code: string;
  field: null | string;
  message: string;
}

class ErrorFromTestApi extends ErrorFromCommandApi<ErrorFromTestCommand> {
  public constructor(code: string) {
    super({ code, field: null, message: "The operation was rejected." }, "ErrorFromTestApi");
  }
}

const CONTEXT_OF_TEST_ERROR = {
  boundary: "route",
  component: "test route",
} as const;

const COUNT_OF_EXPECTED_ERROR_LOGS = 1;

describe("reportError", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reports an unexpected error once even when it reaches multiple feedback boundaries", () => {
    const { errorLogger, loggedCalls } = mockConsoleError();
    const error = new TypeError("Unexpected response shape.");

    expect(reportError(error, CONTEXT_OF_TEST_ERROR)).toBe(true);
    expect(reportError(error, { boundary: "feedback", component: "ErrorAlert" })).toBe(false);
    expect(loggedCalls).toHaveLength(COUNT_OF_EXPECTED_ERROR_LOGS);
    expect(errorLogger).toHaveBeenCalledWith(
      "[Volvelle] Unexpected application failure",
      expect.objectContaining({
        errorMessage: "Unexpected response shape.",
        errorName: "TypeError",
      }),
      error,
    );
  });

  it("does not report an already-reported error again through a new wrapper", () => {
    const { loggedCalls } = mockConsoleError();
    const rootError = new TypeError("The IPC response could not be decoded.");
    const transportError = new ErrorFromCommandTransport("load resources", rootError);
    const routeError = new Error("The route could not be loaded.", { cause: transportError });

    expect(reportError(transportError, CONTEXT_OF_TEST_ERROR)).toBe(true);
    expect(reportError(routeError, CONTEXT_OF_TEST_ERROR)).toBe(false);
    expect(loggedCalls).toHaveLength(COUNT_OF_EXPECTED_ERROR_LOGS);
  });

  it("does not report expected domain rejections", () => {
    const { loggedCalls } = mockConsoleError();

    expect(reportError(new ErrorFromTestApi("NAME_IS_REQUIRED"), CONTEXT_OF_TEST_ERROR)).toBe(
      false,
    );
    expect(loggedCalls).toEqual([]);
  });

  it("keeps wrappers around expected domain rejections console-silent", () => {
    const { loggedCalls } = mockConsoleError();
    const domainError = new ErrorFromTestApi("NAME_IS_REQUIRED");
    const wrappedError = new Error("The form submission was rejected.", { cause: domainError });

    expect(reportError(wrappedError, CONTEXT_OF_TEST_ERROR)).toBe(false);
    expect(loggedCalls).toEqual([]);
  });

  it("reports unknown backend error codes until they are classified as domain rejections", () => {
    const { loggedCalls } = mockConsoleError();
    const error = new ErrorFromTestApi("UNRECOGNIZED_BACKEND_FAILURE");

    expect(reportError(error, CONTEXT_OF_TEST_ERROR)).toBe(true);
    expect(loggedCalls).toHaveLength(COUNT_OF_EXPECTED_ERROR_LOGS);
  });

  it("reports malformed command error responses", () => {
    const { errorLogger, loggedCalls } = mockConsoleError();
    const error = new ErrorForInvalidCommandResponse("Command list_projects not found");

    expect(reportError(error, CONTEXT_OF_TEST_ERROR)).toBe(true);
    expect(loggedCalls).toHaveLength(COUNT_OF_EXPECTED_ERROR_LOGS);
    expect(errorLogger).toHaveBeenCalledWith(
      "[Volvelle] Unexpected application failure",
      expect.objectContaining({
        boundary: "route",
        errorName: "ErrorForInvalidCommandResponse",
      }),
      error,
    );
  });

  it("reports operational backend failures", () => {
    const { errorLogger, loggedCalls } = mockConsoleError();
    const error = new ErrorFromTestApi("STORAGE_ERROR");

    expect(reportError(error, CONTEXT_OF_TEST_ERROR)).toBe(true);
    expect(loggedCalls).toHaveLength(COUNT_OF_EXPECTED_ERROR_LOGS);
    expect(errorLogger).toHaveBeenCalledWith(
      "[Volvelle] Unexpected application failure",
      expect.objectContaining({ errorName: "ErrorFromTestApi" }),
      error,
    );
  });

  it("can report thrown objects that reject property inspection", () => {
    const { errorLogger } = mockConsoleError();
    const error = new Proxy(
      {},
      {
        ownKeys: () => {
          throw new Error("The object cannot be inspected.");
        },
      },
    );

    expect(() => reportError(error, CONTEXT_OF_TEST_ERROR)).not.toThrow();
    expect(errorLogger).toHaveBeenCalledWith(
      "[Volvelle] Unexpected application failure",
      expect.objectContaining({ errorMessage: "uninspectable object", errorName: "object" }),
      "uninspectable object",
    );
  });

  it("can report a revoked proxy without throwing from the reporter", () => {
    const { errorLogger } = mockConsoleError();
    const revocableError = Proxy.revocable({}, {});
    revocableError.revoke();

    expect(() => reportError(revocableError.proxy, CONTEXT_OF_TEST_ERROR)).not.toThrow();
    expect(errorLogger).toHaveBeenCalledWith(
      "[Volvelle] Unexpected application failure",
      expect.objectContaining({ errorMessage: "uninspectable object", errorName: "object" }),
      "uninspectable object",
    );
  });

  it("does not report abort errors, including when wrapped by the command boundary", () => {
    const { loggedCalls } = mockConsoleError();
    const abortError = new DOMException("The query was aborted.", "AbortError");
    const transportError = new ErrorFromCommandTransport("load resources", abortError);

    expect(reportError(abortError, CONTEXT_OF_TEST_ERROR)).toBe(false);
    expect(reportError(transportError, CONTEXT_OF_TEST_ERROR)).toBe(false);
    expect(loggedCalls).toEqual([]);
  });
});
