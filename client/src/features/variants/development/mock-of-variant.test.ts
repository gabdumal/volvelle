import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  createMockVariant,
  getMockPrototypeConfiguration,
  getMockRequirementsForVariantCreation,
  getMockVariantsOfPrototype,
  resetMockVariants,
} from "@/features/variants/development/mock-of-variant";

const ID_OF_PROTOTYPE = "mock-prototype-fixture";
const COUNT_OF_MATCHING_ORIGINS = 2;
const INDEX_OF_FIRST_VARIANT = 0;

const defaultOptionSelectionsOfMock = () => {
  const requirements = getMockRequirementsForVariantCreation(ID_OF_PROTOTYPE);
  return requirements.options.flatMap((option) => {
    const definition = requirements.defaultOriginDefinition.options.find(
      (candidate) => candidate.idOfOption === option.id,
    );

    return typeof definition === "undefined"
      ? []
      : [{ idOfOption: option.id, idOfOptionItem: definition.idOfBaseItem }];
  });
};

afterEach(() => {
  resetMockVariants();
});

describe("Variant development mock", () => {
  it("returns every matching origin for a deduplicated base variant", () => {
    const variants = getMockVariantsOfPrototype(ID_OF_PROTOTYPE);
    const configuration = getMockPrototypeConfiguration(ID_OF_PROTOTYPE);

    expect(variants.status).toBe("ok");
    if (variants.status !== "ok") {
      return;
    }

    const baseVariant = variants.data.at(INDEX_OF_FIRST_VARIANT);
    expect(baseVariant?.origins).toHaveLength(COUNT_OF_MATCHING_ORIGINS);
    expect(baseVariant?.origins.map((origin) => origin.displayName)).toEqual(
      configuration.originDefinitions.map((origin) => origin.displayName),
    );

    const creation = createMockVariant({
      idOfPrototype: ID_OF_PROTOTYPE,
      isActive: true,
      name: "Equivalent base variant",
      notes: "Same base selection.",
      optionSelections: defaultOptionSelectionsOfMock(),
    });

    expect(creation.status).toBe("ok");
    if (creation.status === "ok") {
      expect(creation.data.alreadyExisted).toBe(true);
      expect(creation.data.variant.origins).toHaveLength(COUNT_OF_MATCHING_ORIGINS);
    }
  });
});
