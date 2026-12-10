import { useId, useState } from "react";

import type {
  OptionCategoryOfPrototype_Serialize,
  RequestToCreateVariant_Deserialize,
  ResponseOfVariantCreationRequirements_Serialize,
  ResponseOfVariantCreation_Serialize,
  ResponseOfVariantUpdate_Serialize,
  VariantInPrototypeList_Serialize,
} from "@/shared/api/generated/variants/commands";

import { ErrorFromVariantApi } from "@/features/variants/data-access/api-of-variant";
import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
import {
  DEFAULT_ACTIVATION_OF_VARIANT,
  SCHEMA_OF_FORM_OF_VARIANT,
  type ValuesOfFormOfVariant,
  categoriesInDeclarationOrder,
  createRequestOfVariant,
  createSchemaOfFormOfVariantCreation,
  isActivationOfVariant,
  itemsInDeclarationOrder,
  replaceSelectionOfOptionCategory,
} from "@/features/variants/forms/schemas/schema-of-form-of-variant";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { SelectWithLabel } from "@/shared/components/collections/select-with-label";
import { Feedback } from "@/shared/components/feedback/feedback";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/shared/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/shared/components/ui/radio-group";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { useFormOfEntity } from "@/shared/forms/use-form-of-entity";
import { AT_LEAST_ONE, EMPTY, INDEX_OF_FIRST } from "@/shared/lib/utils";

interface PropsOfFieldsOfFormOfVariantOptions {
  categoriesOfOptions: readonly OptionCategoryOfPrototype_Serialize[];
}

const DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_VARIANT_OPTIONS: PropsOfFieldsOfFormOfVariantOptions = {
  categoriesOfOptions: [],
};
const ID_OF_FIELD_ERROR_FOR_OPTION_SELECTIONS = "variant-option-selections-error";
const DEFAULT_VALUES_OF_FORM_OF_VARIANT: ValuesOfFormOfVariant = {
  activation: DEFAULT_ACTIVATION_OF_VARIANT,
  name: "",
  notes: "",
  optionSelections: [],
};

interface PropsOfFieldsOfFormOfVariant {
  idOfHiddenDescription: string;
  idOfHiddenLabel: string;
  idOfHiddenOption: string;
  idOfIncludedDescription: string;
  idOfIncludedLabel: string;
  idOfIncludedOption: string;
  mode: "create" | "edit";
}

const DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_VARIANT: PropsOfFieldsOfFormOfVariant = {
  idOfHiddenDescription: "",
  idOfHiddenLabel: "",
  idOfHiddenOption: "",
  idOfIncludedDescription: "",
  idOfIncludedLabel: "",
  idOfIncludedOption: "",
  mode: "create",
};

const FieldsOfFormOfVariant = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_VARIANT,
  props: DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_VARIANT,
  render: function render({
    form,
    idOfHiddenDescription,
    idOfHiddenLabel,
    idOfHiddenOption,
    idOfIncludedDescription,
    idOfIncludedLabel,
    idOfIncludedOption,
    mode,
  }) {
    return (
      <FieldSetOfForm title="Definitions">
        <form.AppField name="name">
          {(field) => (
            <field.FieldForText
              label={mode === "create" ? "Name" : "Name (optional)"}
              maxGraphemes={RULES_OF_VARIANT.name.maxGraphemes}
              placeholder="Add a name"
            />
          )}
        </form.AppField>

        <form.AppField name="notes">
          {(field) => (
            <field.FieldForTextarea
              label="Notes"
              maxGraphemes={RULES_OF_VARIANT.notes.maxGraphemes}
              placeholder="Add context about this variant…"
            />
          )}
        </form.AppField>

        <form.AppField name="activation">
          {(field) => {
            const messages = getMessagesOfFieldErrors(field.state.meta.errors);
            const hasErrors = messages.length > EMPTY;

            return (
              <Field data-invalid={hasErrors}>
                <FieldContent>
                  <FieldLabel>Workspace inclusion</FieldLabel>
                </FieldContent>

                <RadioGroup
                  aria-label="Workspace inclusion"
                  aria-required
                  className="grid grid-cols-1 @2xl/page:grid-cols-2"
                  onValueChange={(value) => {
                    if (isActivationOfVariant(value)) {
                      field.handleChange(value);
                    }
                  }}
                  value={field.state.value}
                >
                  <FieldLabel htmlFor={idOfIncludedOption}>
                    <Field orientation="horizontal">
                      <FieldContent>
                        <FieldTitle id={idOfIncludedLabel}>Included</FieldTitle>
                        <FieldDescription id={idOfIncludedDescription}>
                          Make this variant available in the included workspace view.
                        </FieldDescription>
                      </FieldContent>
                      <RadioGroupItem
                        aria-describedby={idOfIncludedDescription}
                        aria-labelledby={idOfIncludedLabel}
                        id={idOfIncludedOption}
                        value="included"
                      />
                    </Field>
                  </FieldLabel>
                  <FieldLabel htmlFor={idOfHiddenOption}>
                    <Field orientation="horizontal">
                      <FieldContent>
                        <FieldTitle id={idOfHiddenLabel}>Hidden</FieldTitle>
                        <FieldDescription id={idOfHiddenDescription}>
                          Keep this variant out of the included workspace view.
                        </FieldDescription>
                      </FieldContent>
                      <RadioGroupItem
                        aria-describedby={idOfHiddenDescription}
                        aria-labelledby={idOfHiddenLabel}
                        id={idOfHiddenOption}
                        value="hidden"
                      />
                    </Field>
                  </FieldLabel>
                </RadioGroup>

                <div>
                  <FieldError errors={messages.map((message) => ({ message }))} />
                </div>
              </Field>
            );
          }}
        </form.AppField>
      </FieldSetOfForm>
    );
  },
});

const FieldsOfFormOfVariantOptions = withForm({
  defaultValues: DEFAULT_VALUES_OF_FORM_OF_VARIANT,
  props: DEFAULT_PROPS_OF_FIELDS_OF_FORM_OF_VARIANT_OPTIONS,
  render: function render({ categoriesOfOptions, form }) {
    const categories = categoriesInDeclarationOrder(categoriesOfOptions);

    if (categories.length === EMPTY) {
      return null;
    }

    return (
      <FieldSetOfForm title="Options">
        <FieldGroup>
          <form.AppField name="optionSelections">
            {(field) => {
              const messages = getMessagesOfFieldErrors(field.state.meta.errors);

              return (
                <FieldGroup>
                  {categories.map((category) => {
                    const selectionsOfCategory = field.state.value.filter(
                      (selection) => selection.idOfOptionCategory === category.id,
                    );
                    const selectedItemId = selectionsOfCategory[INDEX_OF_FIRST]?.idOfOptionItem;
                    const selectedItem = category.items.find((item) => item.id === selectedItemId);
                    const hasErrorForCategory =
                      messages.length > EMPTY &&
                      (selectionsOfCategory.length !== AT_LEAST_ONE ||
                        typeof selectedItem === "undefined");
                    const itemsOfCategory = itemsInDeclarationOrder(category.items);

                    const description = (() => {
                      if (itemsOfCategory.length === EMPTY) {
                        return (
                          <FieldDescription>
                            No selectable items are available for this category.
                          </FieldDescription>
                        );
                      }
                      if (category.tagsOfArguments.length === EMPTY) {
                        return null;
                      }
                      return (
                        <FieldDescription>
                          Arguments: {category.tagsOfArguments.join(", ")}.
                        </FieldDescription>
                      );
                    })();

                    return (
                      <Field key={category.id}>
                        <FieldContent>
                          <FieldLabel>{category.heading}</FieldLabel>
                          {description}
                        </FieldContent>

                        {itemsOfCategory.length === EMPTY ? null : (
                          <SelectWithLabel
                            {...(hasErrorForCategory
                              ? { "aria-describedby": ID_OF_FIELD_ERROR_FOR_OPTION_SELECTIONS }
                              : {})}
                            aria-invalid={hasErrorForCategory}
                            ariaLabel={category.heading}
                            className="w-full"
                            id={`option-category-${category.id}`}
                            onBlur={field.handleBlur}
                            onValueChange={(idOfOptionItem) => {
                              field.handleChange(
                                replaceSelectionOfOptionCategory(
                                  field.state.value,
                                  category.id,
                                  idOfOptionItem,
                                ),
                              );
                            }}
                            options={itemsOfCategory.map((item) => ({
                              label:
                                item.headingsOfMenu.length === EMPTY
                                  ? item.selection
                                  : item.headingsOfMenu.join(" / "),
                              value: item.id,
                            }))}
                            placeholder="Choose an option"
                            value={selectedItemId}
                          />
                        )}

                        <div>
                          {typeof selectedItem !== "undefined" &&
                          selectedItem.description !== null &&
                          selectedItem.description.length > EMPTY ? (
                            <FieldDescription>{selectedItem.description}</FieldDescription>
                          ) : null}
                        </div>
                      </Field>
                    );
                  })}

                  <div>
                    <FieldError
                      errors={messages.map((message) => ({ message }))}
                      id={ID_OF_FIELD_ERROR_FOR_OPTION_SELECTIONS}
                    />
                  </div>
                </FieldGroup>
              );
            }}
          </form.AppField>
        </FieldGroup>
      </FieldSetOfForm>
    );
  },
});

const FIELDS_OF_FORM_OF_VARIANT = ["activation", "name", "notes", "optionSelections"] as const;
type FieldOfFormOfVariant = (typeof FIELDS_OF_FORM_OF_VARIANT)[number];

interface ResultOfFormOfVariantSubmission {
  alreadyExisted: boolean;
  variant: VariantInPrototypeList_Serialize;
}

interface PropsSharedByFormOfVariant {
  defaultValues: ValuesOfFormOfVariant;
  onCancel: () => Promise<unknown>;
}

interface PropsOfFormOfVariantCreation extends PropsSharedByFormOfVariant {
  mode: "create";
  onOpenExistingVariant: (variant: VariantInPrototypeList_Serialize) => Promise<void>;
  onSuccess: (variant: VariantInPrototypeList_Serialize) => Promise<unknown>;
  requirements: ResponseOfVariantCreationRequirements_Serialize;
  submit: (
    request: RequestToCreateVariant_Deserialize,
  ) => Promise<ResponseOfVariantCreation_Serialize>;
}

interface PropsOfFormOfVariantEdition extends PropsSharedByFormOfVariant {
  mode: "edit";
  onSuccess: (variant: VariantInPrototypeList_Serialize) => Promise<unknown>;
  submit: (values: ValuesOfFormOfVariant) => Promise<ResponseOfVariantUpdate_Serialize>;
}

type PropsOfFormOfVariant = PropsOfFormOfVariantCreation | PropsOfFormOfVariantEdition;

const FormOfVariant = (props: PropsOfFormOfVariant) => {
  const idOfIncludedOption = useId();
  const idOfIncludedLabel = `${idOfIncludedOption}-label`;
  const idOfIncludedDescription = `${idOfIncludedOption}-description`;
  const idOfHiddenOption = useId();
  const idOfHiddenLabel = `${idOfHiddenOption}-label`;
  const idOfHiddenDescription = `${idOfHiddenOption}-description`;
  const [errorOfOpeningExistingVariant, setErrorOfOpeningExistingVariant] = useState<unknown>(null);
  const [existingVariant, setExistingVariant] = useState<VariantInPrototypeList_Serialize | null>(
    null,
  );
  const schema =
    props.mode === "create"
      ? createSchemaOfFormOfVariantCreation(props.requirements)
      : SCHEMA_OF_FORM_OF_VARIANT;
  const form = useFormOfEntity<
    ValuesOfFormOfVariant,
    ResultOfFormOfVariantSubmission,
    FieldOfFormOfVariant
  >({
    allowedFields: FIELDS_OF_FORM_OF_VARIANT,
    defaultValues: props.defaultValues,
    getNameOfRecord: (result) => labelOfVariant(result.variant),
    getServerFieldError: (error) =>
      error instanceof ErrorFromVariantApi && (error.field === "name" || error.field === "notes")
        ? { field: error.field, message: error.message }
        : null,
    mode: props.mode,
    namesOfEntity: DEFINITION_OF_VARIANT.names,
    onSuccess: async (result) => {
      if (result.alreadyExisted) {
        setExistingVariant(result.variant);
        return;
      }

      await props.onSuccess(result.variant);
    },
    shouldNotifySuccess: (result) => !result.alreadyExisted,
    submit: async (values) => {
      if (props.mode === "create") {
        const validatedValues = createSchemaOfFormOfVariantCreation(props.requirements).parse(
          values,
        );
        return await props.submit(createRequestOfVariant(props.requirements, validatedValues));
      }

      const updatedVariant = await props.submit(values);
      return { alreadyExisted: false, variant: updatedVariant };
    },
    validator: schema,
  });

  const openExistingVariant = async (): Promise<void> => {
    if (props.mode !== "create" || existingVariant === null) {
      return;
    }

    await props.onOpenExistingVariant(existingVariant);
    setExistingVariant(null);
    setErrorOfOpeningExistingVariant(null);
  };

  const handleOpenExistingVariant = (): void => {
    openExistingVariant().catch((error: unknown) => {
      setErrorOfOpeningExistingVariant(error);
    });
  };

  const handleReturnToForm = (): void => {
    setExistingVariant(null);
    setErrorOfOpeningExistingVariant(null);
  };

  return (
    <form.AppForm>
      <form.FormOfEntity
        mode={props.mode}
        namesOfEntity={DEFINITION_OF_VARIANT.names}
        onCancel={props.onCancel}
      >
        {errorOfOpeningExistingVariant === null ? null : (
          <Feedback
            assertive
            border="simple"
            description="The variant is available, but its details page could not be opened. Retry the action or use the breadcrumbs to return."
            error={errorOfOpeningExistingVariant}
            headingLevel="h2"
            title="Navigation failed"
            tone="destructive"
          />
        )}

        <FieldsOfFormOfVariant
          form={form}
          idOfHiddenDescription={idOfHiddenDescription}
          idOfHiddenLabel={idOfHiddenLabel}
          idOfHiddenOption={idOfHiddenOption}
          idOfIncludedDescription={idOfIncludedDescription}
          idOfIncludedLabel={idOfIncludedLabel}
          idOfIncludedOption={idOfIncludedOption}
          mode={props.mode}
        />

        {props.mode === "create" ? (
          <FieldsOfFormOfVariantOptions
            categoriesOfOptions={props.requirements.categoriesOfOptions}
            form={form}
          />
        ) : null}
      </form.FormOfEntity>

      {props.mode === "create" ? (
        <Dialog
          onOpenChange={(isOpen) => {
            if (!isOpen) {
              setExistingVariant(null);
              setErrorOfOpeningExistingVariant(null);
            }
          }}
          open={existingVariant !== null}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>An equivalent variant already exists</DialogTitle>
              <DialogDescription>
                The selected configuration matches “
                {existingVariant === null ? "" : labelOfVariant(existingVariant)}”.
              </DialogDescription>
            </DialogHeader>

            <DialogFooter>
              <Button onClick={handleReturnToForm} type="button" variant="outline">
                Return to form
              </Button>
              <Button onClick={handleOpenExistingVariant} type="button">
                View existing variant
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </form.AppForm>
  );
};

export { FormOfVariant };
