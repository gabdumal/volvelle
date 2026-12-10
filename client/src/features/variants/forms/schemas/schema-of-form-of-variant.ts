import { z } from "zod";

import type {
  OptionOfPrototype_Serialize,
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
  idOfOption: z.string(),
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

const optionsInDeclarationOrder = (
  options: readonly OptionOfPrototype_Serialize[],
): OptionOfPrototype_Serialize[] =>
  [...options].sort((left, right) => left.declarationOrder - right.declarationOrder);

const itemsInDeclarationOrder = (
  items: OptionOfPrototype_Serialize["items"],
): OptionOfPrototype_Serialize["items"] =>
  [...items].sort((left, right) => left.declarationOrder - right.declarationOrder);

const createDefaultValuesOfFormOfVariantCreation = (
  requirements: ResponseOfVariantCreationRequirements_Serialize,
): ValuesOfFormOfVariant => ({
  activation: DEFAULT_ACTIVATION_OF_VARIANT,
  name: "",
  notes: "",
  optionSelections: optionsInDeclarationOrder(requirements.options).flatMap((option) => {
    const defaultOption = requirements.defaultOriginDefinition.options.find(
      (candidate) => candidate.idOfOption === option.id,
    );
    const defaultItem = itemsInDeclarationOrder(option.items).find(
      (item) => item.id === defaultOption?.idOfBaseItem,
    );

    return typeof defaultItem === "undefined"
      ? []
      : [{ idOfOption: option.id, idOfOptionItem: defaultItem.id }];
  }),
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
    const options = optionsInDeclarationOrder(requirements.options);

    for (const option of options) {
      const selectionsOfOption = values.optionSelections.filter(
        (selection) => selection.idOfOption === option.id,
      );

      if (selectionsOfOption.length === AT_LEAST_ONE) {
        const selectedItem = option.items.find(
          (item) => item.id === selectionsOfOption[INDEX_OF_FIRST].idOfOptionItem,
        );

        if (typeof selectedItem === "undefined") {
          context.addIssue({
            code: "custom",
            message: `Choose an available item for ${option.name}.`,
            path: ["optionSelections"],
          });
        }
      } else {
        context.addIssue({
          code: "custom",
          message: `Choose exactly one item for ${option.name}.`,
          path: ["optionSelections"],
        });
      }
    }

    const idsOfOptions = new Set(options.map((option) => option.id));

    if (values.optionSelections.some((selection) => !idsOfOptions.has(selection.idOfOption))) {
      context.addIssue({
        code: "custom",
        message: "The selection contains an option that is not available for this prototype.",
        path: ["optionSelections"],
      });
    }
  });

const replaceSelectionOfOption = (
  selections: readonly OptionSelection[],
  idOfOption: string,
  idOfOptionItem: string | null,
): OptionSelection[] => {
  const selectionsOfOtherOptions = selections.filter(
    (selection) => selection.idOfOption !== idOfOption,
  );

  return idOfOptionItem === null || idOfOptionItem.length === EMPTY
    ? selectionsOfOtherOptions
    : [...selectionsOfOtherOptions, { idOfOption, idOfOptionItem }];
};

const createRequestOfVariant = (
  requirements: ResponseOfVariantCreationRequirements_Serialize,
  values: ValidatedValuesOfFormOfVariant,
): RequestToCreateVariant_Deserialize => {
  const selectionsByIdOfOption = new Map(
    values.optionSelections.map((selection) => [selection.idOfOption, selection]),
  );
  const name = values.name.trim();

  return {
    idOfPrototype: requirements.idOfPrototype,
    isActive: values.activation === "included",
    name: name.length === EMPTY ? null : name,
    notes: values.notes,
    optionSelections: optionsInDeclarationOrder(requirements.options).flatMap((option) => {
      const selection = selectionsByIdOfOption.get(option.id);
      return typeof selection === "undefined" ? [] : [selection];
    }),
  };
};

export {
  DEFAULT_ACTIVATION_OF_VARIANT,
  SCHEMA_OF_FORM_OF_VARIANT,
  createDefaultValuesOfFormOfVariantCreation,
  createRequestOfVariant,
  replaceSelectionOfOption,
  createSchemaOfFormOfVariantCreation,
  optionsInDeclarationOrder,
  getValuesOfFormOfVariant,
  itemsInDeclarationOrder,
  isActivationOfVariant,
};
export type { ValuesOfFormOfVariant, ValidatedValuesOfFormOfVariant };
