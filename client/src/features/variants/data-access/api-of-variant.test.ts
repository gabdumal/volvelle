import { describe, expect, it } from "vite-plus/test";

import {
  ErrorFromVariantApi,
  isNotFoundErrorOfVariant,
} from "@/features/variants/data-access/api-of-variant";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";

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
});
