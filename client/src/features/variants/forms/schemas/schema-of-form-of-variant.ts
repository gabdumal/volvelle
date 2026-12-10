import { z } from "zod";

import type {
  OptionCategoryOfPrototype_Serialize,
  OptionSelection,
  RequestToCreateVariant_Deserialize,
  ResponseOfVariantCreationRequirements_Serialize,
  VariantInPrototypeList,
} from "@/shared/api/generated/variants/commands";

import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { createSchemaOfEntityNotes } from "@/shared/forms/schemas/schema-of-entity-notes";
import { countGraphemes } from "@/shared/lib/strings";
import { AT_LEAST_ONE, EMPTY, INDEX_OF_FIRST } from "@/shared/lib/utils";

const SCHEMA_OF_OPTION_SELECTION_FOR_FORM = z.object({
  idOfOptionCategory: z.string(),
  idOfOptionItem: z.string(),
}) satisfies z.ZodType<OptionSelection>;

const VALUES_OF_ACTIVATION_OF_VARIANT = ["included", "hidden"] as const;
type ActivationOfVariant = (typeof VALUES_OF_ACTIVATION_OF_VARIANT)[number];

const DEFAULT_ACTIVATION_OF_VARIANT: ActivationOfVariant = "included";

const isActivationOfVariant = (value: unknown): value is ActivationOfVariant =>
  VALUES_OF_ACTIVATION_OF_VARIANT.some((activation) => activation === value);

const SCHEMA_OF_FORM_OF_VARIANT = z.object({
  activation: z.enum(VALUES_OF_ACTIVATION_OF_VARIANT, {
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

type ValuesOfFormOfVariant = z.input<typeof SCHEMA_OF_FORM_OF_VARIANT>;
type ValidatedValuesOfFormOfVariant = z.output<typeof SCHEMA_OF_FORM_OF_VARIANT>;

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
): ValuesOfFormOfVariant => ({
  activation: DEFAULT_ACTIVATION_OF_VARIANT,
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

const getValuesOfFormOfVariant = (variant: VariantInPrototypeList): ValuesOfFormOfVariant => ({
  activation: variant.isActive ? "included" : "hidden",
  name: variant.name ?? "",
  notes: variant.notes,
  optionSelections: variant.optionSelections,
});

const createSchemaOfFormOfVariantCreation = (
  requirements: ResponseOfVariantCreationRequirements_Serialize,
) =>
  SCHEMA_OF_FORM_OF_VARIANT.superRefine((values, context) => {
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
  values: ValidatedValuesOfFormOfVariant,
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
  DEFAULT_ACTIVATION_OF_VARIANT,
  SCHEMA_OF_FORM_OF_VARIANT,
  createDefaultValuesOfFormOfVariantCreation,
  createRequestOfVariant,
  replaceSelectionOfOptionCategory,
  createSchemaOfFormOfVariantCreation,
  categoriesInDeclarationOrder,
  getValuesOfFormOfVariant,
  itemsInDeclarationOrder,
  isActivationOfVariant,
};
export type { ValuesOfFormOfVariant, ValidatedValuesOfFormOfVariant };
