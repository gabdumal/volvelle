import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";

import {
  ErrorForInvalidApiResponse,
  validateApiResponse,
} from "@/shared/api/validation-of-api-response";
import { AT_LEAST_ONE } from "@/shared/lib/utils";

const SCHEMA_OF_TEST_RESOURCE = z.object({
  id: z.string().min(AT_LEAST_ONE),
  name: z.string(),
});

describe("API response validation", () => {
  it("returns a response that satisfies its runtime schema", () => {
    const response = { id: "resource-1", name: "Resource" };

    expect(validateApiResponse(SCHEMA_OF_TEST_RESOURCE, response, "resource")).toEqual(response);
  });

  it("rejects an incomplete response with a safe resource-specific error", () => {
    expect(() =>
      validateApiResponse(SCHEMA_OF_TEST_RESOURCE, { id: "resource-1" }, "resource"),
    ).toThrow(ErrorForInvalidApiResponse);
  });
});
