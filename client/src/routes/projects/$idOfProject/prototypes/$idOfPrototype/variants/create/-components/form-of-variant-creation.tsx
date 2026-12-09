import { useId, useState } from "react";

import type {
  OptionCategoryOfPrototype_Serialize,
  RequestToCreateVariant_Deserialize,
  ResponseOfVariantCreationRequirements_Serialize,
  ResponseOfVariantCreation_Serialize,
  VariantInPrototypeList_Serialize,
} from "@/shared/api/generated/variants/commands";

import { ErrorFromVariantApi } from "@/features/variants/data-access/api-of-variant";
import {
  type ValuesOfFormOfVariantCreation,
  categoriesInDeclarationOrder,
  createRequestOfVariant,
  createSchemaOfFormOfVariantCreation,
  isActivationOfVariantCreation,
  itemsInDeclarationOrder,
  replaceSelectionOfOptionCategory,
} from "@/features/variants/forms/schemas/schema-of-form-of-variant-creation";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { NAMES_OF_VARIANT } from "@/shared/api/generated/variants/names";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { SelectWithLabel } from "@/shared/components/collections/select-with-label";
import { ErrorAlert } from "@/shared/components/feedback/error-alert";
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
  FieldLabel,
  FieldTitle,
} from "@/shared/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/shared/components/ui/radio-group";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { useAppForm, withForm } from "@/shared/forms/hooks-of-app-form";
import { getMessagesOfFieldErrors } from "@/shared/forms/messages-of-field-errors";
import { AT_LEAST_ONE, EMPTY, INDEX_OF_FIRST } from "@/shared/lib/utils";

interface PropsOfFieldsForOptionCategories {
  categoriesOfOptions: readonly OptionCategoryOfPrototype_Serialize[];
}

const DEFAULT_PROPS_OF_FIELDS_FOR_OPTION_CATEGORIES: PropsOfFieldsForOptionCategories = {
  categoriesOfOptions: [],
};
const ID_OF_FIELD_ERROR_FOR_OPTION_SELECTIONS = "variant-option-selections-error";
const DEFAULT_VALUES_FOR_OPTION_CATEGORY_FIELDS: ValuesOfFormOfVariantCreation = {
  activation: "",
  name: "",
  notes: "",
  optionSelections: [],
};

const FieldsForOptionCategories = withForm({
  defaultValues: DEFAULT_VALUES_FOR_OPTION_CATEGORY_FIELDS,
  props: DEFAULT_PROPS_OF_FIELDS_FOR_OPTION_CATEGORIES,
  render: function render({ categoriesOfOptions, form }) {
    const categories = categoriesInDeclarationOrder(categoriesOfOptions);

    return (
      <form.AppField name="optionSelections">
        {(field) => {
          const messages = getMessagesOfFieldErrors(field.state.meta.errors);

          return (
            <div className="flex flex-col gap-4">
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

                return (
                  <FieldSetOfForm
                    description={
                      category.tagsOfArguments.length === EMPTY
                        ? ""
                        : `Arguments: ${category.tagsOfArguments.join(", ")}`
                    }
                    key={category.id}
                    title={category.heading}
                  >
                    <Field>
                      {itemsOfCategory.length === EMPTY ? (
                        <FieldDescription>
                          No selectable items are available for this category.
                        </FieldDescription>
                      ) : (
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
                      {typeof selectedItem !== "undefined" &&
                      selectedItem.description !== null &&
                      selectedItem.description.length > EMPTY ? (
                        <FieldDescription>{selectedItem.description}</FieldDescription>
                      ) : null}
                    </Field>
                  </FieldSetOfForm>
                );
              })}
              {categories.length === EMPTY ? (
                <p className="text-sm text-muted-foreground">
                  This game has no selectable option categories. Its Default game configuration can
                  be created directly.
                </p>
              ) : null}
              <FieldError
                errors={messages.map((message) => ({ message }))}
                id={ID_OF_FIELD_ERROR_FOR_OPTION_SELECTIONS}
              />
            </div>
          );
        }}
      </form.AppField>
    );
  },
});

interface PropsOfFormOfVariantCreation {
  defaultValues: ValuesOfFormOfVariantCreation;
  onCancel: () => Promise<unknown>;
  onOpenExistingVariant: (variant: VariantInPrototypeList_Serialize) => Promise<void>;
  onSuccess: (variant: VariantInPrototypeList_Serialize) => Promise<void>;
  requirements: ResponseOfVariantCreationRequirements_Serialize;
  submit: (
    request: RequestToCreateVariant_Deserialize,
  ) => Promise<ResponseOfVariantCreation_Serialize>;
}

const FormOfVariantCreation = ({
  defaultValues,
  onCancel,
  onOpenExistingVariant,
  onSuccess,
  requirements,
  submit,
}: PropsOfFormOfVariantCreation) => {
  const idOfIncludedOption = useId();
  const idOfIncludedLabel = `${idOfIncludedOption}-label`;
  const idOfIncludedDescription = `${idOfIncludedOption}-description`;
  const idOfHiddenOption = useId();
  const idOfHiddenLabel = `${idOfHiddenOption}-label`;
  const idOfHiddenDescription = `${idOfHiddenOption}-description`;
  const [submissionError, setSubmissionError] = useState<{
    error: unknown;
    kind: "creation" | "navigation";
  } | null>(null);
  const [existingVariant, setExistingVariant] = useState<VariantInPrototypeList_Serialize | null>(
    null,
  );
  const form = useAppForm({
    defaultValues,
    onSubmit: async ({ formApi, value }) => {
      setSubmissionError(null);

      try {
        const validatedValues = createSchemaOfFormOfVariantCreation(requirements).parse(value);
        const result = await submit(createRequestOfVariant(requirements, validatedValues));

        if (result.alreadyExisted) {
          setExistingVariant(result.variant);
          return;
        }

        try {
          await onSuccess(result.variant);
        } catch (navigationError: unknown) {
          setSubmissionError({ error: navigationError, kind: "navigation" });
        }
      } catch (errorFromApi: unknown) {
        if (
          errorFromApi instanceof ErrorFromVariantApi &&
          (errorFromApi.field === "name" || errorFromApi.field === "notes")
        ) {
          const { field } = errorFromApi;
          const { message } = errorFromApi;
          formApi.setFieldMeta(field, (previous) => ({
            ...previous,
            errorMap: { ...previous.errorMap, onServer: message },
          }));
          return;
        }

        setSubmissionError({ error: errorFromApi, kind: "creation" });
      }
    },
    validators: { onSubmit: createSchemaOfFormOfVariantCreation(requirements) },
  });

  const handleOpenExistingVariant = async (): Promise<void> => {
    if (existingVariant === null) {
      return;
    }

    await onOpenExistingVariant(existingVariant);
    setExistingVariant(null);
  };

  const handleReturnToForm = (): void => {
    setExistingVariant(null);
  };

  return (
    <form.AppForm>
      <form.FormForEntity mode="create" namesOfEntity={NAMES_OF_VARIANT} onCancel={onCancel}>
        {submissionError === null ? null : (
          <ErrorAlert
            description={
              submissionError.kind === "creation"
                ? "The variant could not be created. Review the diagnostic details and try again. Your selections have been preserved."
                : "The variant is available, but its details page could not be opened. Retry the action or use the breadcrumbs to return."
            }
            error={submissionError.error}
            headingLevel="h2"
            title={
              submissionError.kind === "creation" ? "Variant creation failed" : "Navigation failed"
            }
          />
        )}
        <FieldSetOfForm
          description="The initial selections come from the Default game configuration. Choose exactly one item in each category."
          title="Option configuration"
        >
          <FieldsForOptionCategories
            categoriesOfOptions={requirements.categoriesOfOptions}
            form={form}
          />
        </FieldSetOfForm>
        <FieldSetOfForm
          description="A name is optional. Notes and inclusion status are only applied when a new variant is created."
          title="Variant details"
        >
          <form.AppField name="name">
            {(field) => (
              <field.FieldForText
                label="Name (optional)"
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
        </FieldSetOfForm>
        <FieldSetOfForm
          description="No inclusion default is selected. Choose explicitly how this variant should appear in the workspace."
          title="Workspace inclusion"
        >
          <form.AppField name="activation">
            {(field) => {
              const messages = getMessagesOfFieldErrors(field.state.meta.errors);
              const hasErrors = messages.length > EMPTY;

              return (
                <Field data-invalid={hasErrors}>
                  <RadioGroup
                    aria-label="Workspace inclusion"
                    aria-required
                    onValueChange={(value) => {
                      if (isActivationOfVariantCreation(value)) {
                        field.handleChange(value);
                      }
                    }}
                    value={field.state.value}
                  >
                    <FieldLabel
                      className="w-full rounded-xl border p-3"
                      htmlFor={idOfIncludedOption}
                    >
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
                    <FieldLabel className="w-full rounded-xl border p-3" htmlFor={idOfHiddenOption}>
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
                  <FieldError errors={messages.map((message) => ({ message }))} />
                </Field>
              );
            }}
          </form.AppField>
        </FieldSetOfForm>
      </form.FormForEntity>
      <Dialog
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setExistingVariant(null);
          }
        }}
        open={existingVariant !== null}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>An equivalent variant already exists</DialogTitle>
            <DialogDescription>
              The selected configuration matches “
              {existingVariant === null ? "" : labelOfVariant(existingVariant)}”. The existing
              Variant keeps its current name, notes, and inclusion status. Your form entries have
              not changed it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={handleReturnToForm} type="button" variant="outline">
              Return to form
            </Button>
            <Button
              onClick={() => {
                handleOpenExistingVariant().catch((error: unknown) => {
                  setSubmissionError({ error, kind: "navigation" });
                });
              }}
              type="button"
            >
              View existing variant
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form.AppForm>
  );
};

export { FormOfVariantCreation };
