import { describe, expect, it } from "vite-plus/test";

import {
  ErrorFromVariantApi,
  isLoadErrorOfVariant,
  isNotFoundErrorOfVariant,
} from "@/features/variants/data-access/api-of-variant";
import {
  ErrorForInvalidCommandResponse,
  ErrorFromCommandTransport,
} from "@/shared/api/api-for-commands";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";
import { ErrorForInvalidApiResponse } from "@/shared/api/validation-of-api-response";

const createErrorFromVariantApi = (code: string): ErrorFromVariantApi =>
  new ErrorFromVariantApi({ code, field: null, message: "Variant request failed." });

describe("Variant resource error classification", () => {
  it("recognizes catalogue and variant not-found errors", () => {
    expect(
      isNotFoundErrorOfVariant(
        createErrorFromVariantApi(ERROR_CODES_OF_VARIANT.catalogueOfVariantsNotFound),
      ),
    ).toBe(true);
    expect(
      isNotFoundErrorOfVariant(createErrorFromVariantApi(ERROR_CODES_OF_VARIANT.variantNotFound)),
    ).toBe(true);
  });

  it("does not classify validation errors as not-found", () => {
    expect(
      isNotFoundErrorOfVariant(createErrorFromVariantApi(ERROR_CODES_OF_VARIANT.nameIsDuplicate)),
    ).toBe(false);
  });

  it("recognizes expected resource loading failures", () => {
    expect(
      isLoadErrorOfVariant(createErrorFromVariantApi(ERROR_CODES_OF_VARIANT.storageError)),
    ).toBe(true);
    expect(isLoadErrorOfVariant(new ErrorFromCommandTransport("load variants", new Error()))).toBe(
      true,
    );
    expect(isLoadErrorOfVariant(new ErrorForInvalidApiResponse("variant catalogue"))).toBe(true);
    expect(isLoadErrorOfVariant(new ErrorForInvalidCommandResponse())).toBe(true);
  });

  it("does not hide unexpected programming errors", () => {
    expect(isLoadErrorOfVariant(new TypeError("unexpected"))).toBe(false);
  });
});
