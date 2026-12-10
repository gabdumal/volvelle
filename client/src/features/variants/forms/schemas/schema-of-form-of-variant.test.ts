import { describe, expect, it } from "vite-plus/test";

import {
  ALTERNATIVE_VARIANT,
  VARIANT_CREATION_REQUIREMENTS,
} from "@/features/variants/development/fixtures-of-variant";
import {
  SCHEMA_OF_FORM_OF_VARIANT,
  type ValidatedValuesOfFormOfVariant,
  createDefaultValuesOfFormOfVariantCreation,
  createRequestOfVariant,
  createSchemaOfFormOfVariantCreation,
  getValuesOfFormOfVariant,
  replaceSelectionOfOption,
} from "@/features/variants/forms/schemas/schema-of-form-of-variant";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { AT_LEAST_ONE, EMPTY } from "@/shared/lib/utils";

const DEFAULT_VALUES = createDefaultValuesOfFormOfVariantCreation(VARIANT_CREATION_REQUIREMENTS);
const VALID_VALUES: ValidatedValuesOfFormOfVariant = {
  ...DEFAULT_VALUES,
  name: "  Large board  ",
  notes: "Designer notes",
};

const getValuesWithoutDefaultForPlayers = () => ({
  ...VALID_VALUES,
  optionSelections: DEFAULT_VALUES.optionSelections.filter(
    (selection) => selection.idOfOption !== VARIANT_CREATION_REQUIREMENTS.options[AT_LEAST_ONE].id,
  ),
});

describe("Variant form schema", () => {
  it("allows an unnamed variant and enforces the generated name and notes limits", () => {
    const validValues = { ...DEFAULT_VALUES, name: "", notes: "" };
    const overLimitName = "x".repeat(RULES_OF_VARIANT.name.maxGraphemes + AT_LEAST_ONE);
    const overLimitNotes = "x".repeat(RULES_OF_VARIANT.notes.maxGraphemes + AT_LEAST_ONE);

    expect(SCHEMA_OF_FORM_OF_VARIANT.safeParse(validValues).success).toBe(true);
    expect(
      SCHEMA_OF_FORM_OF_VARIANT.safeParse({ ...validValues, name: overLimitName }).success,
    ).toBe(false);
    expect(
      SCHEMA_OF_FORM_OF_VARIANT.safeParse({ ...validValues, notes: overLimitNotes }).success,
    ).toBe(false);
  });

  it("initializes one selection per option from the Default game origin", () => {
    expect(DEFAULT_VALUES.optionSelections).toEqual([
      {
        idOfOption: VARIANT_CREATION_REQUIREMENTS.options[EMPTY].id,
        idOfOptionItem: VARIANT_CREATION_REQUIREMENTS.options[EMPTY].items[EMPTY].id,
      },
      {
        idOfOption: VARIANT_CREATION_REQUIREMENTS.options[AT_LEAST_ONE].id,
        idOfOptionItem: VARIANT_CREATION_REQUIREMENTS.options[AT_LEAST_ONE].items[EMPTY].id,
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

  it("loads an existing variant's definitions and inclusion without changing its selections", () => {
    const defaultValues = getValuesOfFormOfVariant(ALTERNATIVE_VARIANT);

    expect(defaultValues).toEqual({
      activation: "hidden",
      name: "Large board",
      notes: ALTERNATIVE_VARIANT.notes,
      optionSelections: ALTERNATIVE_VARIANT.optionSelections,
    });
    expect(SCHEMA_OF_FORM_OF_VARIANT.safeParse(defaultValues).success).toBe(true);
  });

  it("requires exactly one available item per option", () => {
    const schema = createSchemaOfFormOfVariantCreation(VARIANT_CREATION_REQUIREMENTS);

    expect(schema.safeParse(VALID_VALUES).success).toBe(true);
    expect(schema.safeParse({ ...VALID_VALUES, optionSelections: [] }).success).toBe(false);
    expect(schema.safeParse(getValuesWithoutDefaultForPlayers()).success).toBe(false);
    expect(
      schema.safeParse({
        ...VALID_VALUES,
        optionSelections: [...VALID_VALUES.optionSelections, VALID_VALUES.optionSelections[EMPTY]],
      }).success,
    ).toBe(false);
  });

  it("replaces only the selected option and preserves the remaining selections", () => {
    const [boardOption, playersOption] = DEFAULT_VALUES.optionSelections;
    const idOfAlternativeBoardItem =
      VARIANT_CREATION_REQUIREMENTS.options[EMPTY].items[AT_LEAST_ONE].id;

    expect(
      replaceSelectionOfOption(
        DEFAULT_VALUES.optionSelections,
        boardOption.idOfOption,
        idOfAlternativeBoardItem,
      ),
    ).toEqual([
      playersOption,
      {
        idOfOption: boardOption.idOfOption,
        idOfOptionItem: idOfAlternativeBoardItem,
      },
    ]);
    expect(
      replaceSelectionOfOption(DEFAULT_VALUES.optionSelections, boardOption.idOfOption, null),
    ).toEqual([playersOption]);
  });

  it("rejects an item that does not belong to its selected option", () => {
    const schema = createSchemaOfFormOfVariantCreation(VARIANT_CREATION_REQUIREMENTS);
    const invalidValues = {
      ...VALID_VALUES,
      optionSelections: [
        {
          idOfOption: VARIANT_CREATION_REQUIREMENTS.options[EMPTY].id,
          idOfOptionItem: VARIANT_CREATION_REQUIREMENTS.options[AT_LEAST_ONE].items[EMPTY].id,
        },
        VALID_VALUES.optionSelections[AT_LEAST_ONE],
      ],
    };

    expect(schema.safeParse(invalidValues).success).toBe(false);
  });

  it("builds an operation request in option declaration order without expanding combinations", () => {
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
    expect(request.optionSelections).toHaveLength(VARIANT_CREATION_REQUIREMENTS.options.length);
  });

  it("sends an empty optional name as null", () => {
    const request = createRequestOfVariant(VARIANT_CREATION_REQUIREMENTS, {
      ...VALID_VALUES,
      name: "  ",
    });

    expect(request.name).toBeNull();
  });

  it("allows a requirements response with no options", () => {
    const requirementsWithoutOptions = {
      ...VARIANT_CREATION_REQUIREMENTS,
      defaultOriginDefinition: {
        ...VARIANT_CREATION_REQUIREMENTS.defaultOriginDefinition,
        options: [],
      },
      options: [],
    };
    const defaultValues = createDefaultValuesOfFormOfVariantCreation(requirementsWithoutOptions);
    const schema = createSchemaOfFormOfVariantCreation(requirementsWithoutOptions);

    expect(defaultValues.optionSelections).toEqual([]);
    expect(schema.safeParse(defaultValues).success).toBe(true);
    expect(createRequestOfVariant(requirementsWithoutOptions, defaultValues)).toMatchObject({
      isActive: true,
      optionSelections: [],
    });
  });
});
