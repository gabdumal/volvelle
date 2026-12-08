import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import {
  ErrorForInvalidApiResponse,
  validateApiResponse,
} from "@/shared/api/validation-of-api-response";
import { AT_LEAST_ONE } from "@/shared/lib/utils";
import { mockConsoleError } from "@/test/mock-console-error";

const SCHEMA_OF_TEST_RESOURCE = z.object({
  id: z.string().min(AT_LEAST_ONE),
  name: z.string(),
});

const COUNT_OF_EXPECTED_ERROR_LOGS = 1;

describe("API response validation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns a response that satisfies its runtime schema", () => {
    const response = { id: "resource-1", name: "Resource" };

    expect(
      validateApiResponse({
        nameOfResource: "resource",
        response,
        schema: SCHEMA_OF_TEST_RESOURCE,
      }),
    ).toEqual(response);
  });

  it("preserves schema issues and reports an invalid response once", () => {
    const { errorLogger, loggedCalls } = mockConsoleError();
    let capturedError: unknown = null;

    try {
      validateApiResponse({
        nameOfResource: "resource",
        response: { id: "resource-1" },
        schema: SCHEMA_OF_TEST_RESOURCE,
      });
    } catch (error: unknown) {
      capturedError = error;
    }

    expect(capturedError).toBeInstanceOf(ErrorForInvalidApiResponse);
    expect(capturedError).toMatchObject({
      issues: [expect.objectContaining({ code: "invalid_type", path: ["name"] })],
      nameOfResource: "resource",
    });
    expect(loggedCalls).toHaveLength(COUNT_OF_EXPECTED_ERROR_LOGS);
    expect(errorLogger).toHaveBeenCalledWith(
      "[Volvelle] Unexpected application failure",
      expect.objectContaining({
        boundary: "api-response-validation",
        resource: "resource",
      }),
      capturedError,
    );
  });
});
