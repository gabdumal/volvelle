import type { ReactNode } from "react";

import type { DtoOfVariant } from "@/shared/api/generated/variants/commands";

import { ErrorFromVariantApi } from "@/features/variants/api/api-of-variant";
import { useUpdateAnnotationsMutationOfVariant } from "@/features/variants/api/mutations-of-variant";
import { DEFINITION_OF_VARIANT } from "@/features/variants/definition-of-variant";
import {
  FIELDS_OF_FORM_OF_VARIANT_ANNOTATIONS,
  type FieldOfFormOfVariantAnnotations,
  SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS,
  type ValuesOfFormOfVariantAnnotations,
  getValuesOfFormOfVariantAnnotations,
} from "@/features/variants/forms/schema-of-form-of-variant-annotations";
import { labelOfVariant } from "@/features/variants/utilities-of-variant";
import { RULES_OF_VARIANT } from "@/shared/api/generated/variants/rules";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";
import { EMPTY } from "@/shared/lib/utils";

interface ResultOfFormOfVariantAnnotations {
  name: string;
  variant: DtoOfVariant;
}

interface PropsOfFormOfVariantAnnotations {
  breadcrumbs?: ReactNode;
  onCancel: () => Promise<unknown>;
  onSuccess: (variant: DtoOfVariant) => Promise<unknown>;
  variant: DtoOfVariant;
}

const FormOfVariantAnnotations = ({
  breadcrumbs,
  onCancel,
  onSuccess,
  variant,
}: PropsOfFormOfVariantAnnotations) => {
  const mutation = useUpdateAnnotationsMutationOfVariant();
  const form = useFormForEntity<
    ValuesOfFormOfVariantAnnotations,
    ResultOfFormOfVariantAnnotations,
    FieldOfFormOfVariantAnnotations
  >({
    allowedFields: FIELDS_OF_FORM_OF_VARIANT_ANNOTATIONS,
    defaultValues: getValuesOfFormOfVariantAnnotations(variant),
    getServerFieldError: (error) =>
      error instanceof ErrorFromVariantApi
        ? { field: error.field ?? null, message: error.message }
        : null,
    mode: "edit",
    namesOfEntity: DEFINITION_OF_VARIANT.names,
    onSuccess: async (result) => await onSuccess(result.variant),
    submit: async (values) => {
      const updatedVariant = await mutation.mutateAsync({
        idOfPrototype: variant.idOfPrototype,
        idOfVariant: variant.id,
        name: values.name.trim().length > EMPTY ? values.name.trim() : null,
        notes: values.notes,
      });

      return {
        name: updatedVariant.name ?? labelOfVariant(updatedVariant),
        variant: updatedVariant,
      };
    },
    validator: SCHEMA_OF_FORM_OF_VARIANT_ANNOTATIONS,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        breadcrumbs={breadcrumbs}
        mode="edit"
        namesOfEntity={DEFINITION_OF_VARIANT.names}
        onCancel={onCancel}
        subtitle="Update the variant's name and notes. Its compiled configuration and Ludii provenance are read-only."
      >
        <form.AppField name="name">
          {(field) => (
            <field.FieldForText
              description="Names must be unique within this prototype. Leave the field blank to keep this variant unnamed."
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
      </form.FormOfEntity>
    </form.AppForm>
  );
};

export { FormOfVariantAnnotations };
