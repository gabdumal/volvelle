import { z } from "zod";

import type {
  OptionCategoryOfPrototype_Serialize,
  OptionSelection,
  RequestToCreateVariant_Deserialize,
  ResponseOfVariantCreationRequirements_Serialize,
} from "@/shared/api/generated/variants/commands";

import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { createSchemaOfEntityNotes } from "@/shared/forms/schemas/schema-of-entity-notes";
import { countGraphemes } from "@/shared/lib/strings";
import { AT_LEAST_ONE, EMPTY, INDEX_OF_FIRST } from "@/shared/lib/utils";

const SCHEMA_OF_OPTION_SELECTION_FOR_FORM = z.object({
  idOfOptionCategory: z.string(),
  idOfOptionItem: z.string(),
}) satisfies z.ZodType<OptionSelection>;

const VALUES_OF_ACTIVATION_OF_VARIANT_CREATION = ["included", "hidden"] as const;
type ActivationOfVariantCreation = (typeof VALUES_OF_ACTIVATION_OF_VARIANT_CREATION)[number];

const DEFAULT_ACTIVATION_OF_VARIANT_CREATION: ActivationOfVariantCreation = "included";

const isActivationOfVariantCreation = (value: unknown): value is ActivationOfVariantCreation =>
  VALUES_OF_ACTIVATION_OF_VARIANT_CREATION.some((activation) => activation === value);

const SCHEMA_OF_FORM_OF_VARIANT_CREATION = z.object({
  activation: z.enum(VALUES_OF_ACTIVATION_OF_VARIANT_CREATION, {
    error: "Choose whether this variant should be included or hidden.",
  }),
  name: z
    .string()
    .refine(
      (value) => countGraphemes(value.trim()) <= RULES_OF_VARIANT.name.maxGraphemes,
      `The name cannot exceed ${RULES_OF_VARIANT.name.maxGraphemes} graphemes.`,
    ),
  notes: createSchemaOfEntityNotes(RULES_OF_VARIANT.notes.maxGraphemes),
  optionSelections: z.array(SCHEMA_OF_OPTION_SELECTION_FOR_FORM),
});

type ValuesOfFormOfVariantCreation = z.input<typeof SCHEMA_OF_FORM_OF_VARIANT_CREATION>;
type ValidatedValuesOfFormOfVariantCreation = z.output<typeof SCHEMA_OF_FORM_OF_VARIANT_CREATION>;

const categoriesInDeclarationOrder = (
  categories: readonly OptionCategoryOfPrototype_Serialize[],
): OptionCategoryOfPrototype_Serialize[] =>
  [...categories].sort((left, right) => left.declarationOrder - right.declarationOrder);

const itemsInDeclarationOrder = (
  items: OptionCategoryOfPrototype_Serialize["items"],
): OptionCategoryOfPrototype_Serialize["items"] =>
  [...items].sort((left, right) => left.declarationOrder - right.declarationOrder);

const createDefaultValuesOfFormOfVariantCreation = (
  requirements: ResponseOfVariantCreationRequirements_Serialize,
): ValuesOfFormOfVariantCreation => ({
  activation: DEFAULT_ACTIVATION_OF_VARIANT_CREATION,
  name: "",
  notes: "",
  optionSelections: categoriesInDeclarationOrder(requirements.categoriesOfOptions).flatMap(
    (category) => {
      const defaultCategory = requirements.defaultOriginDefinition.categories.find(
        (candidate) => candidate.idOfOptionCategory === category.id,
      );
      const defaultItem = itemsInDeclarationOrder(category.items).find(
        (item) => item.id === defaultCategory?.idOfBaseOptionItem,
      );

      return typeof defaultItem === "undefined"
        ? []
        : [
            {
              idOfOptionCategory: category.id,
              idOfOptionItem: defaultItem.id,
            },
          ];
    },
  ),
});

const createSchemaOfFormOfVariantCreation = (
  requirements: ResponseOfVariantCreationRequirements_Serialize,
) =>
  SCHEMA_OF_FORM_OF_VARIANT_CREATION.superRefine((values, context) => {
    const categories = categoriesInDeclarationOrder(requirements.categoriesOfOptions);

    for (const category of categories) {
      const selectionsOfCategory = values.optionSelections.filter(
        (selection) => selection.idOfOptionCategory === category.id,
      );

      if (selectionsOfCategory.length === AT_LEAST_ONE) {
        const selectedItem = category.items.find(
          (item) => item.id === selectionsOfCategory[INDEX_OF_FIRST].idOfOptionItem,
        );

        if (typeof selectedItem === "undefined") {
          context.addIssue({
            code: "custom",
            message: `Choose an available item for ${category.heading}.`,
            path: ["optionSelections"],
          });
        }
      } else {
        context.addIssue({
          code: "custom",
          message: `Choose exactly one option for ${category.heading}.`,
          path: ["optionSelections"],
        });
      }
    }

    const idsOfCategories = new Set(categories.map((category) => category.id));

    if (
      values.optionSelections.some(
        (selection) => !idsOfCategories.has(selection.idOfOptionCategory),
      )
    ) {
      context.addIssue({
        code: "custom",
        message:
          "The selection contains an option category that is not available for this prototype.",
        path: ["optionSelections"],
      });
    }
  });

const replaceSelectionOfOptionCategory = (
  selections: readonly OptionSelection[],
  idOfOptionCategory: string,
  idOfOptionItem: string | null,
): OptionSelection[] => {
  const selectionsOfOtherCategories = selections.filter(
    (selection) => selection.idOfOptionCategory !== idOfOptionCategory,
  );

  return idOfOptionItem === null || idOfOptionItem.length === EMPTY
    ? selectionsOfOtherCategories
    : [...selectionsOfOtherCategories, { idOfOptionCategory, idOfOptionItem }];
};

const createRequestOfVariant = (
  requirements: ResponseOfVariantCreationRequirements_Serialize,
  values: ValidatedValuesOfFormOfVariantCreation,
): RequestToCreateVariant_Deserialize => {
  const selectionsByIdOfCategory = new Map(
    values.optionSelections.map((selection) => [selection.idOfOptionCategory, selection]),
  );
  const name = values.name.trim();

  return {
    idOfPrototype: requirements.idOfPrototype,
    isActive: values.activation === "included",
    name: name.length === EMPTY ? null : name,
    notes: values.notes,
    optionSelections: categoriesInDeclarationOrder(requirements.categoriesOfOptions).flatMap(
      (category) => {
        const selection = selectionsByIdOfCategory.get(category.id);
        return typeof selection === "undefined" ? [] : [selection];
      },
    ),
  };
};

export {
  DEFAULT_ACTIVATION_OF_VARIANT_CREATION,
  createDefaultValuesOfFormOfVariantCreation,
  createRequestOfVariant,
  replaceSelectionOfOptionCategory,
  createSchemaOfFormOfVariantCreation,
  categoriesInDeclarationOrder,
  itemsInDeclarationOrder,
  isActivationOfVariantCreation,
};
export type { ValuesOfFormOfVariantCreation, ValidatedValuesOfFormOfVariantCreation };
