import { describe, expect, it } from "vite-plus/test";

import {
  ApiErrorOfVariant,
  isLoadErrorOfVariant,
  isNotFoundErrorOfVariant,
} from "@/features/variants/api/variant.api";
import { CommandTransportError, InvalidCommandErrorResponse } from "@/shared/api/command-api";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";
import { InvalidApiResponseError } from "@/shared/api/validate-api-response";

const createVariantApiError = (code: string): ApiErrorOfVariant =>
  new ApiErrorOfVariant({ code, field: null, message: "Variant request failed." });

describe("Variant resource error classification", () => {
  it("recognizes catalogue and variant not-found errors", () => {
    expect(
      isNotFoundErrorOfVariant(createVariantApiError(ERROR_CODES_OF_VARIANT.catalogueWasNotFound)),
    ).toBe(true);
    expect(
      isNotFoundErrorOfVariant(createVariantApiError(ERROR_CODES_OF_VARIANT.variantWasNotFound)),
    ).toBe(true);
  });

  it("does not classify validation errors as not-found", () => {
    expect(
      isNotFoundErrorOfVariant(createVariantApiError(ERROR_CODES_OF_VARIANT.nameIsDuplicate)),
    ).toBe(false);
  });

  it("recognizes expected resource loading failures", () => {
    expect(isLoadErrorOfVariant(createVariantApiError(ERROR_CODES_OF_VARIANT.storageError))).toBe(
      true,
    );
    expect(isLoadErrorOfVariant(new CommandTransportError("load variants", new Error()))).toBe(
      true,
    );
    expect(isLoadErrorOfVariant(new InvalidApiResponseError("variant catalogue"))).toBe(true);
    expect(isLoadErrorOfVariant(new InvalidCommandErrorResponse())).toBe(true);
  });

  it("does not hide unexpected programming errors", () => {
    expect(isLoadErrorOfVariant(new TypeError("unexpected"))).toBe(false);
  });
});
