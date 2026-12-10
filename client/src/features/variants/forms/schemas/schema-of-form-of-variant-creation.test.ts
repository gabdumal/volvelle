import { describe, expect, it } from "vite-plus/test";

import { VARIANT_CREATION_REQUIREMENTS } from "@/features/variants/development/fixtures-of-variant";
import {
  type ValidatedValuesOfFormOfVariantCreation,
  createDefaultValuesOfFormOfVariantCreation,
  createRequestOfVariant,
  createSchemaOfFormOfVariantCreation,
  replaceSelectionOfOptionCategory,
} from "@/features/variants/forms/schemas/schema-of-form-of-variant-creation";
import { AT_LEAST_ONE, EMPTY } from "@/shared/lib/utils";

const DEFAULT_VALUES = createDefaultValuesOfFormOfVariantCreation(VARIANT_CREATION_REQUIREMENTS);
const VALID_VALUES: ValidatedValuesOfFormOfVariantCreation = {
  ...DEFAULT_VALUES,
  name: "  Large board  ",
  notes: "Designer notes",
};

const getValuesWithoutDefaultForPlayers = () => ({
  ...VALID_VALUES,
  optionSelections: DEFAULT_VALUES.optionSelections.filter(
    (selection) =>
      selection.idOfOptionCategory !==
      VARIANT_CREATION_REQUIREMENTS.categoriesOfOptions[AT_LEAST_ONE].id,
  ),
});

describe("Variant creation form schema", () => {
  it("initializes one selection per category from the Default game configuration", () => {
    expect(DEFAULT_VALUES.optionSelections).toEqual([
      {
        idOfOptionCategory: VARIANT_CREATION_REQUIREMENTS.categoriesOfOptions[EMPTY].id,
        idOfOptionItem: VARIANT_CREATION_REQUIREMENTS.categoriesOfOptions[EMPTY].items[EMPTY].id,
      },
      {
        idOfOptionCategory: VARIANT_CREATION_REQUIREMENTS.categoriesOfOptions[AT_LEAST_ONE].id,
        idOfOptionItem:
          VARIANT_CREATION_REQUIREMENTS.categoriesOfOptions[AT_LEAST_ONE].items[EMPTY].id,
      },
    ]);
    expect(DEFAULT_VALUES.activation).toBe("included");
  });

  it("defaults to included, accepts hidden, and rejects unknown activation values", () => {
    const schema = createSchemaOfFormOfVariantCreation(VARIANT_CREATION_REQUIREMENTS);

    expect(schema.safeParse(VALID_VALUES).success).toBe(true);
    expect(schema.safeParse({ ...VALID_VALUES, activation: "hidden" }).success).toBe(true);
    expect(schema.safeParse({ ...VALID_VALUES, activation: "other" }).success).toBe(false);
    expect(createRequestOfVariant(VARIANT_CREATION_REQUIREMENTS, VALID_VALUES).isActive).toBe(true);
  });

  it("requires exactly one available item per option category", () => {
    const schema = createSchemaOfFormOfVariantCreation(VARIANT_CREATION_REQUIREMENTS);

    expect(schema.safeParse(VALID_VALUES).success).toBe(true);
    expect(schema.safeParse({ ...VALID_VALUES, optionSelections: [] }).success).toBe(false);
    expect(schema.safeParse(getValuesWithoutDefaultForPlayers()).success).toBe(false);
  });

  it("replaces only the selected category and preserves the remaining selections", () => {
    const [boardCategory, playerCategory] = DEFAULT_VALUES.optionSelections;
    const idOfAlternativeBoardItem =
      VARIANT_CREATION_REQUIREMENTS.categoriesOfOptions[EMPTY].items[AT_LEAST_ONE].id;

    expect(
      replaceSelectionOfOptionCategory(
        DEFAULT_VALUES.optionSelections,
        boardCategory.idOfOptionCategory,
        idOfAlternativeBoardItem,
      ),
    ).toEqual([
      playerCategory,
      {
        idOfOptionCategory: boardCategory.idOfOptionCategory,
        idOfOptionItem: idOfAlternativeBoardItem,
      },
    ]);
    expect(
      replaceSelectionOfOptionCategory(
        DEFAULT_VALUES.optionSelections,
        boardCategory.idOfOptionCategory,
        null,
      ),
    ).toEqual([playerCategory]);
  });

  it("rejects an item that does not belong to its selected category", () => {
    const schema = createSchemaOfFormOfVariantCreation(VARIANT_CREATION_REQUIREMENTS);
    const invalidValues = {
      ...VALID_VALUES,
      optionSelections: [
        {
          idOfOptionCategory: VARIANT_CREATION_REQUIREMENTS.categoriesOfOptions[EMPTY].id,
          idOfOptionItem:
            VARIANT_CREATION_REQUIREMENTS.categoriesOfOptions[AT_LEAST_ONE].items[EMPTY].id,
        },
        VALID_VALUES.optionSelections[AT_LEAST_ONE],
      ],
    };

    expect(schema.safeParse(invalidValues).success).toBe(false);
  });

  it("builds an operation request in category order without expanding combinations", () => {
    const request = createRequestOfVariant(VARIANT_CREATION_REQUIREMENTS, {
      ...VALID_VALUES,
      activation: "hidden",
      optionSelections: [...VALID_VALUES.optionSelections].reverse(),
    });

    expect(request).toEqual({
      idOfPrototype: VARIANT_CREATION_REQUIREMENTS.idOfPrototype,
      isActive: false,
      name: "Large board",
      notes: "Designer notes",
      optionSelections: DEFAULT_VALUES.optionSelections,
    });
    expect(request.optionSelections).toHaveLength(
      VARIANT_CREATION_REQUIREMENTS.categoriesOfOptions.length,
    );
  });

  it("sends an empty optional name as null", () => {
    const request = createRequestOfVariant(VARIANT_CREATION_REQUIREMENTS, {
      ...VALID_VALUES,
      name: "  ",
    });

    expect(request.name).toBeNull();
  });

  it("allows a requirements response with no option categories", () => {
    const requirementsWithoutCategories = {
      ...VARIANT_CREATION_REQUIREMENTS,
      categoriesOfOptions: [],
    };
    const defaultValues = createDefaultValuesOfFormOfVariantCreation(requirementsWithoutCategories);
    const schema = createSchemaOfFormOfVariantCreation(requirementsWithoutCategories);

    expect(defaultValues.optionSelections).toEqual([]);
    expect(schema.safeParse(defaultValues).success).toBe(true);
    expect(createRequestOfVariant(requirementsWithoutCategories, defaultValues)).toMatchObject({
      isActive: true,
      optionSelections: [],
    });
  });
});
