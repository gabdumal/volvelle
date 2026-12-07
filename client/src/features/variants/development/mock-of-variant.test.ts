import { beforeEach, describe, expect, it } from "vite-plus/test";

import type { RequestToCreateVariant } from "@/shared/api/generated/variants/commands";

import {
  createMockVariant,
  getMockCatalogueOfVariant,
  resetMockVariantCatalogues,
  updateMockActivationOfVariant,
  updateMockAnnotationsOfVariant,
} from "@/features/variants/development/mock-of-variant";
import { ERROR_CODES_OF_VARIANT } from "@/shared/api/generated/variants/errors";

const ID_OF_PROTOTYPE = "00000000-0000-4000-8000-000000000010";
const ID_OF_DEFAULT_VARIANT = "00000000-0000-4000-8000-000000000001";
const ID_OF_OPTION_CATEGORY = "mock-option-category-end-rules";
const ID_OF_OPTION_ITEM_CAPTURE_ALL = "mock-option-item-capture-all-dogs";
const ID_OF_OPTION_ITEM_CAPTURE_FIVE = "mock-option-item-capture-five-dogs";
const COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS = 1;
const COUNT_OF_VARIANTS = 1;
const COUNT_OF_OPTION_CATEGORIES = 1;
const COUNT_OF_OPTION_ITEMS = 2;
const COUNT_OF_ORIGIN_DEFINITIONS = 1;

const requestToCreateAlternativeVariant = (
  overrides: Partial<RequestToCreateVariant> = {},
): RequestToCreateVariant => ({
  idOfPrototype: ID_OF_PROTOTYPE,
  isActive: true,
  name: "Alternative Adugo",
  notes: "Original notes",
  optionSelections: [
    {
      idOfOptionCategory: ID_OF_OPTION_CATEGORY,
      idOfOptionItem: ID_OF_OPTION_ITEM_CAPTURE_FIVE,
    },
  ],
  ...overrides,
});

beforeEach(() => {
  resetMockVariantCatalogues();
});

describe("Adugo Variant mock", () => {
  it("contains the inspected choices but automatically materializes only the Default Game", () => {
    const catalogue = getMockCatalogueOfVariant(ID_OF_PROTOTYPE);

    expect(catalogue.countOfAutomaticBaseConfigurations).toBe(
      COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS,
    );
    expect(catalogue.variants).toHaveLength(COUNT_OF_VARIANTS);
    expect(catalogue.inspection.categoriesOfOptions).toHaveLength(COUNT_OF_OPTION_CATEGORIES);
    expect(catalogue.inspection.categoriesOfOptions[0].items).toHaveLength(COUNT_OF_OPTION_ITEMS);
    expect(catalogue.inspection.originDefinitions).toHaveLength(COUNT_OF_ORIGIN_DEFINITIONS);
    expect(catalogue.variants[0].optionSelections).toEqual([
      {
        idOfOptionCategory: ID_OF_OPTION_CATEGORY,
        idOfOptionItem: ID_OF_OPTION_ITEM_CAPTURE_ALL,
      },
    ]);
    expect(catalogue.variants[0].origins).toEqual([
      expect.objectContaining({ displayName: "Default Game", kind: "defaultGame" }),
    ]);
  });

  it("creates a valid configuration with no matching named Origin", () => {
    getMockCatalogueOfVariant(ID_OF_PROTOTYPE);

    const result = createMockVariant(requestToCreateAlternativeVariant());

    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.data.alreadyExisted).toBe(false);
      expect(result.data.variant.origins).toEqual([]);
      expect(result.data.variant.optionsInEffect).toEqual([
        "End Rules: Capture at least five dogs",
      ]);
    }
  });

  it("reuses an equivalent Variant without overwriting annotations or activation", () => {
    getMockCatalogueOfVariant(ID_OF_PROTOTYPE);
    const firstCreation = createMockVariant(requestToCreateAlternativeVariant());
    expect(firstCreation.status).toBe("ok");
    if (firstCreation.status !== "ok") {
      return;
    }

    const duplicateCreation = createMockVariant(
      requestToCreateAlternativeVariant({
        isActive: false,
        name: "A different name",
        notes: "These notes must not replace the existing annotations.",
      }),
    );

    expect(duplicateCreation.status).toBe("ok");
    if (duplicateCreation.status === "ok") {
      expect(duplicateCreation.data.alreadyExisted).toBe(true);
      expect(duplicateCreation.data.variant.id).toBe(firstCreation.data.variant.id);
      expect(duplicateCreation.data.variant.name).toBe("Alternative Adugo");
      expect(duplicateCreation.data.variant.notes).toBe("Original notes");
      expect(duplicateCreation.data.variant.isActive).toBe(true);
    }
  });

  it("rejects incomplete or invalid Option Selections", () => {
    getMockCatalogueOfVariant(ID_OF_PROTOTYPE);

    const result = createMockVariant(requestToCreateAlternativeVariant({ optionSelections: [] }));

    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.error.code).toBe(ERROR_CODES_OF_VARIANT.invalidOptionConfiguration);
    }
  });

  it("stages activation updates in the in-memory catalogue", () => {
    getMockCatalogueOfVariant(ID_OF_PROTOTYPE);
    const result = updateMockActivationOfVariant({
      idOfPrototype: ID_OF_PROTOTYPE,
      updates: [{ idOfVariant: ID_OF_DEFAULT_VARIANT, isActive: false }],
    });

    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.data.variants[0].isActive).toBe(false);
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

  it("rejects a new configuration whose name is already used by a sibling Variant", () => {
    getMockCatalogueOfVariant(ID_OF_PROTOTYPE);
    const update = updateMockAnnotationsOfVariant({
      idOfPrototype: ID_OF_PROTOTYPE,
      idOfVariant: ID_OF_DEFAULT_VARIANT,
      name: "Classic Adugo",
      notes: "The default objective.",
    });
    const result = createMockVariant(requestToCreateAlternativeVariant({ name: "classic adugo" }));

    expect(update.status).toBe("ok");
    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.error.code).toBe(ERROR_CODES_OF_VARIANT.nameIsDuplicate);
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
    const alternativeCreation = createMockVariant(
      requestToCreateAlternativeVariant({ name: "Alternative Adugo" }),
    );

    expect(firstUpdate.status).toBe("ok");
    expect(alternativeCreation.status).toBe("ok");
    if (alternativeCreation.status === "ok") {
      const duplicateUpdate = updateMockAnnotationsOfVariant({
        idOfPrototype: ID_OF_PROTOTYPE,
        idOfVariant: alternativeCreation.data.variant.id,
        name: "classic adugo",
        notes: "The alternative objective.",
      });

      expect(duplicateUpdate.status).toBe("error");
      if (duplicateUpdate.status === "error") {
        expect(duplicateUpdate.error.code).toBe(ERROR_CODES_OF_VARIANT.nameIsDuplicate);
      }
    }
  });
});
