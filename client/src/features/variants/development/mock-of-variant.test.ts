// oxlint-disable no-magic-numbers

import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  getMockCatalogueOfVariant,
  resetMockVariantCatalogues,
  updateMockActivationOfVariant,
  updateMockAnnotationsOfVariant,
} from "@/features/variants/development/mock-of-variant";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";

const ID_OF_PROTOTYPE = "00000000-0000-4000-8000-000000000010";
const ID_OF_DEFAULT_VARIANT = "00000000-0000-4000-8000-000000000001";
const ID_OF_ALTERNATIVE_VARIANT = "00000000-0000-4000-8000-000000000002";

beforeEach(() => {
  resetMockVariantCatalogues();
});

describe("Adugo variant design catalogue", () => {
  it("contains the two choices declared by the Adugo description", () => {
    const catalogue = getMockCatalogueOfVariant(ID_OF_PROTOTYPE);

    expect(catalogue.countOfCandidates).toBe(2);
    expect(catalogue.variants).toHaveLength(2);
    expect(catalogue.variants[0].optionsInEffect).toEqual(["End Rules: Capture all the dogs"]);
    expect(catalogue.variants[0].isActive).toBe(true);
    expect(catalogue.variants[1].optionsInEffect).toEqual([
      "End Rules: Capture at least five dogs",
    ]);
    expect(catalogue.variants[1].isActive).toBe(false);
  });

  it("stages activation updates in the in-memory catalogue", () => {
    getMockCatalogueOfVariant(ID_OF_PROTOTYPE);
    const result = updateMockActivationOfVariant({
      idOfPrototype: ID_OF_PROTOTYPE,
      updates: [{ idOfVariant: ID_OF_ALTERNATIVE_VARIANT, isActive: true }],
    });

    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      const alternativeVariant = result.data.variants.find(
        (variant) => variant.id === ID_OF_ALTERNATIVE_VARIANT,
      );
      expect(alternativeVariant?.isActive).toBe(true);
    }
  });

  it("rejects annotations when the prototype catalogue does not exist", () => {
    const result = updateMockAnnotationsOfVariant({
      idOfPrototype: ID_OF_PROTOTYPE,
      idOfVariant: ID_OF_DEFAULT_VARIANT,
      name: "Classic Adugo",
      notes: "",
    });

    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.error.code).toBe(ERROR_CODES_OF_VARIANT.variantNotFound);
    }
  });

  it("allows annotations but rejects duplicate sibling names", () => {
    getMockCatalogueOfVariant(ID_OF_PROTOTYPE);
    const firstUpdate = updateMockAnnotationsOfVariant({
      idOfPrototype: ID_OF_PROTOTYPE,
      idOfVariant: ID_OF_DEFAULT_VARIANT,
      name: "Classic Adugo",
      notes: "The default objective.",
    });
    const duplicateUpdate = updateMockAnnotationsOfVariant({
      idOfPrototype: ID_OF_PROTOTYPE,
      idOfVariant: ID_OF_ALTERNATIVE_VARIANT,
      name: "classic adugo",
      notes: "The alternative objective.",
    });

    expect(firstUpdate.status).toBe("ok");
    expect(duplicateUpdate.status).toBe("error");
    if (duplicateUpdate.status === "error") {
      expect(duplicateUpdate.error.code).toBe(ERROR_CODES_OF_VARIANT.nameIsDuplicate);
    }
  });
});
