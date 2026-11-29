import { describe, expect, it } from "vite-plus/test";

import { SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS } from "@/features/variants/forms/form-of-variant-annotations.schema";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { AT_LEAST_ONE } from "@/shared/lib/utils";

const EMPTY_NAME = "";
const EMPTY_NOTES = "";

const valuesOfForm = (name: string, notes = EMPTY_NOTES) => ({ name, notes });

describe("Variant annotation form schema", () => {
  it("allows an unnamed variant", () => {
    expect(SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS.safeParse(valuesOfForm(EMPTY_NAME)).success).toBe(
      true,
    );
  });

  it("enforces the generated name grapheme limit", () => {
    const overLimitName = "x".repeat(RULES_OF_VARIANT.name.maxGraphemes + AT_LEAST_ONE);

    expect(
      SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS.safeParse(valuesOfForm(overLimitName)).success,
    ).toBe(false);
  });

  it("enforces the generated notes grapheme limit", () => {
    const overLimitNotes = "x".repeat(RULES_OF_VARIANT.notes.maxGraphemes + AT_LEAST_ONE);

    expect(
      SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS.safeParse(valuesOfForm(EMPTY_NAME, overLimitNotes))
        .success,
    ).toBe(false);
  });
});
