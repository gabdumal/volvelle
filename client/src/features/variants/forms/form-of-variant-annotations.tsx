import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { ErrorFromVariantApi } from "@/features/variants/data-access/api-of-variant";
import { DEFINITION_OF_VARIANT } from "@/features/variants/data-access/definition-of-variant";
import {
  FIELDS_OF_FORM_OF_VARIANT_ANNOTATIONS,
  type FieldOfFormOfVariantAnnotations,
  SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS,
  type ValuesOfFormOfVariantAnnotations,
} from "@/features/variants/forms/schemas/schema-of-form-of-variant-annotations";
import { labelOfVariant } from "@/features/variants/model/utilities-of-variant";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { FieldSetOfForm } from "@/shared/forms/fields/field-set-of-form";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";

interface PropsOfFormOfVariantAnnotations {
  defaultValues: ValuesOfFormOfVariantAnnotations;
  onCancel: () => Promise<unknown>;
  onSuccess: (variant: DtoOfVariant) => Promise<unknown>;
  submit: (values: ValuesOfFormOfVariantAnnotations) => Promise<DtoOfVariant>;
}

const FormOfVariantAnnotations = ({
  defaultValues,
  onCancel,
  onSuccess,
  submit,
}: PropsOfFormOfVariantAnnotations) => {
  const form = useFormForEntity<
    ValuesOfFormOfVariantAnnotations,
    DtoOfVariant,
    FieldOfFormOfVariantAnnotations
  >({
    allowedFields: FIELDS_OF_FORM_OF_VARIANT_ANNOTATIONS,
    defaultValues,
    getNameOfRecord: labelOfVariant,
    getServerFieldError: (error) =>
      error instanceof ErrorFromVariantApi
        ? { field: error.field ?? null, message: error.message }
        : null,
    mode: "edit",
    namesOfEntity: DEFINITION_OF_VARIANT.names,
    onSuccess,
    submit,
    validator: SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS,
  });

  return (
    <form.AppForm>
      <form.FormForEntity
        mode="edit"
        namesOfEntity={DEFINITION_OF_VARIANT.names}
        onCancel={onCancel}
      >
        <FieldSetOfForm title="Definitions">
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
      </form.FormForEntity>
    </form.AppForm>
  );
};

export { FormOfVariantAnnotations };
