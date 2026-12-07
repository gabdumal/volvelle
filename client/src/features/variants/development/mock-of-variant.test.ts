import { beforeEach, describe, expect, it } from "vite-plus/test";

import type {
  OptionSelection,
  RequestToCreateVariant_Deserialize,
} from "@/shared/api/generated/variants/commands";

import {
  createMockVariant,
  getMockAutomaticVariantMaterializationOfPrototype,
  getMockPrototypeConfiguration,
  getMockRequirementsForVariantCreation,
  getMockVariantsOfPrototype,
  resetMockVariants,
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
const COUNT_OF_MATCHING_ORIGINS = 2;
const COUNT_OF_OPTION_CATEGORIES = 1;
const COUNT_OF_OPTION_ITEMS = 2;
const COUNT_OF_FAILED_AUTOMATIC_BASE_CONFIGURATIONS = 0;

const requestToCreateAlternativeVariant = (
  overrides: Partial<RequestToCreateVariant_Deserialize> = {},
): RequestToCreateVariant_Deserialize => ({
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
  resetMockVariants();
});

describe("Adugo Variant mock operation reads", () => {
  it("returns Variant creation requirements without exposing Origin Definitions", () => {
    const requirements = getMockRequirementsForVariantCreation(ID_OF_PROTOTYPE);

    expect(requirements.idOfPrototype).toBe(ID_OF_PROTOTYPE);
    expect(requirements.categoriesOfOptions).toHaveLength(COUNT_OF_OPTION_CATEGORIES);
    expect(requirements.categoriesOfOptions[0].items).toHaveLength(COUNT_OF_OPTION_ITEMS);
    expect(requirements).not.toHaveProperty("originDefinitions");
  });

  it("returns a separate read-only Prototype configuration with Origin Definitions", () => {
    const configuration = getMockPrototypeConfiguration(ID_OF_PROTOTYPE);

    expect(configuration.idOfPrototype).toBe(ID_OF_PROTOTYPE);
    expect(configuration.categoriesOfOptions).toHaveLength(COUNT_OF_OPTION_CATEGORIES);
    expect(configuration.originDefinitions).toHaveLength(COUNT_OF_MATCHING_ORIGINS);
    expect(configuration.originDefinitions[0].categories[0].selectionMode).toBe("fixed");
    expect(configuration.originDefinitions[1].categories[0].selectionMode).toBe("variation");
  });

  it("returns detached Prototype configuration snapshots", () => {
    const firstRead = getMockPrototypeConfiguration(ID_OF_PROTOTYPE);
    firstRead.originDefinitions[0].categories[0].idsOfAllowedOptionItems.push("modified");

    const secondRead = getMockPrototypeConfiguration(ID_OF_PROTOTYPE);
    expect(secondRead.originDefinitions[0].categories[0].idsOfAllowedOptionItems).toEqual([
      ID_OF_OPTION_ITEM_CAPTURE_ALL,
    ]);
  });

  it("returns only the current Variant list from its own read", () => {
    const result = getMockVariantsOfPrototype(ID_OF_PROTOTYPE);

    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.data).toHaveLength(COUNT_OF_VARIANTS);
      expect(result.data[0].optionSelections).toEqual([
        {
          idOfOptionCategory: ID_OF_OPTION_CATEGORY,
          idOfOptionItem: ID_OF_OPTION_ITEM_CAPTURE_ALL,
        },
      ]);
      expect(result.data[0].origins).toEqual([
        expect.objectContaining({ displayName: "Default Game", kind: "defaultGame" }),
      ]);
    }
  });

  it("returns detached snapshots instead of mutable references to mock state", () => {
    const firstRead = getMockVariantsOfPrototype(ID_OF_PROTOTYPE);
    expect(firstRead.status).toBe("ok");
    if (firstRead.status !== "ok") {
      return;
    }

    firstRead.data[0].origins[0].displayName = "Modified outside mock state";
    firstRead.data[0].optionSelections[0].idOfOptionItem = "modified-outside-mock-state";

    const secondRead = getMockVariantsOfPrototype(ID_OF_PROTOTYPE);
    expect(secondRead.status).toBe("ok");
    if (secondRead.status === "ok") {
      expect(secondRead.data[0].origins[0].displayName).toBe("Default Game");
      expect(secondRead.data[0].optionSelections).toEqual([
        {
          idOfOptionCategory: ID_OF_OPTION_CATEGORY,
          idOfOptionItem: ID_OF_OPTION_ITEM_CAPTURE_ALL,
        },
      ]);
    }
  });

  it("returns automatic materialization counts independently of the Variant list", () => {
    const materialization = getMockAutomaticVariantMaterializationOfPrototype(ID_OF_PROTOTYPE);

    expect(materialization.countOfAutomaticBaseConfigurations).toBe(
      COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS,
    );
    expect(materialization.countOfSuccessfulAutomaticBaseConfigurations).toBe(
      COUNT_OF_AUTOMATIC_BASE_CONFIGURATIONS,
    );
    expect(materialization.countOfFailedAutomaticBaseConfigurations).toBe(
      COUNT_OF_FAILED_AUTOMATIC_BASE_CONFIGURATIONS,
    );
    expect(materialization.diagnostics).toEqual([]);
  });
});

describe("Adugo Variant mock mutations", () => {
  it("matches a variable Origin when its selected Option Item is allowed", () => {
    getMockVariantsOfPrototype(ID_OF_PROTOTYPE);

    const result = createMockVariant(requestToCreateAlternativeVariant());

    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.data.alreadyExisted).toBe(false);
      expect(result.data.variant.origins).toEqual([
        expect.objectContaining({ displayName: "Standard Ruleset", kind: "ruleset" }),
      ]);
      expect(result.data.variant.optionsInEffect).toEqual([
        "End Rules: Capture at least five dogs",
      ]);
    }
  });

  it("reuses an equivalent Variant without overwriting annotations or activation", () => {
    getMockVariantsOfPrototype(ID_OF_PROTOTYPE);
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

  it("reconciles every matching Origin when reusing the automatic base Variant", () => {
    getMockVariantsOfPrototype(ID_OF_PROTOTYPE);

    const result = createMockVariant(
      requestToCreateAlternativeVariant({
        name: "A different annotation",
        optionSelections: [
          {
            idOfOptionCategory: ID_OF_OPTION_CATEGORY,
            idOfOptionItem: ID_OF_OPTION_ITEM_CAPTURE_ALL,
          },
        ],
      }),
    );

    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.data.alreadyExisted).toBe(true);
      expect(result.data.variant.id).toBe(ID_OF_DEFAULT_VARIANT);
      expect(result.data.variant.name).toBeNull();
      expect(result.data.variant.origins).toHaveLength(COUNT_OF_MATCHING_ORIGINS);
    }
  });

  it("rejects unknown, duplicate, and incomplete Option Selections", () => {
    const invalidSelections: { description: string; selections: OptionSelection[] }[] = [
      {
        description: "an unknown category",
        selections: [
          { idOfOptionCategory: "unknown-category", idOfOptionItem: ID_OF_OPTION_ITEM_CAPTURE_ALL },
        ],
      },
      {
        description: "an unknown item",
        selections: [{ idOfOptionCategory: ID_OF_OPTION_CATEGORY, idOfOptionItem: "unknown-item" }],
      },
      {
        description: "a duplicate category",
        selections: [
          {
            idOfOptionCategory: ID_OF_OPTION_CATEGORY,
            idOfOptionItem: ID_OF_OPTION_ITEM_CAPTURE_ALL,
          },
          {
            idOfOptionCategory: ID_OF_OPTION_CATEGORY,
            idOfOptionItem: ID_OF_OPTION_ITEM_CAPTURE_FIVE,
          },
        ],
      },
      { description: "a missing category selection", selections: [] },
    ];

    getMockVariantsOfPrototype(ID_OF_PROTOTYPE);
    for (const { description, selections } of invalidSelections) {
      const result = createMockVariant(
        requestToCreateAlternativeVariant({ optionSelections: selections }),
      );

      expect(result.status, description).toBe("error");
      if (result.status === "error") {
        expect(result.error.code).toBe(ERROR_CODES_OF_VARIANT.invalidOptionConfiguration);
      }
    }
  });

  it("updates activations and returns no replacement list payload", () => {
    getMockVariantsOfPrototype(ID_OF_PROTOTYPE);
    const result = updateMockActivationOfVariant({
      idOfPrototype: ID_OF_PROTOTYPE,
      updates: [{ idOfVariant: ID_OF_DEFAULT_VARIANT, isActive: false }],
    });

    expect(result).toEqual({ data: null, status: "ok" });
    const updatedVariants = getMockVariantsOfPrototype(ID_OF_PROTOTYPE);
    expect(updatedVariants.status).toBe("ok");
    if (updatedVariants.status === "ok") {
      expect(updatedVariants.data[0].isActive).toBe(false);
    }
  });

  it("rejects activation updates when the prototype inspection does not exist", () => {
    const result = updateMockActivationOfVariant({
      idOfPrototype: ID_OF_PROTOTYPE,
      updates: [{ idOfVariant: ID_OF_DEFAULT_VARIANT, isActive: false }],
    });

    expect(result.status).toBe("error");
    if (result.status === "error") {
      expect(result.error.code).toBe(ERROR_CODES_OF_VARIANT.inspectionOfPrototypeNotFound);
    }
  });

  it("rejects annotations when the Variant does not exist", () => {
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
    getMockVariantsOfPrototype(ID_OF_PROTOTYPE);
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
    getMockVariantsOfPrototype(ID_OF_PROTOTYPE);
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
