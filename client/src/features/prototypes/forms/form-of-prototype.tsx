import type { ReactNode } from "react";

import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { ErrorFromPrototypeApi } from "@/features/prototypes/api/api-of-prototype";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/definition-of-prototype";
import {
  FIELDS_OF_FORM_OF_PROTOTYPE,
  FIELDS_OF_FORM_OF_PROTOTYPE_FOR_EDIT,
  type FieldOfFormOfPrototype,
  FieldsOfFormOfPrototype,
} from "@/features/prototypes/forms/fields-of-form-of-prototype";
import {
  DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  SCHEMA_OF_FORM_OF_PROTOTYPE,
  type ValuesOfFormOfPrototype,
} from "@/features/prototypes/forms/schema-of-form-of-prototype";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";

interface PropsOfFormOfPrototype {
  breadcrumbs?: ReactNode;
  defaultValues?: ValuesOfFormOfPrototype;
  mode?: "create" | "edit";
  onCancel: () => Promise<unknown>;
  onSuccess: (prototype: DtoOfSummaryOfPrototype) => Promise<unknown>;
  submit: (values: ValuesOfFormOfPrototype) => Promise<DtoOfSummaryOfPrototype>;
}

const FormOfPrototype = ({
  breadcrumbs,
  defaultValues = DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  mode = "create",
  onCancel,
  onSuccess,
  submit,
}: PropsOfFormOfPrototype) => {
  const form = useFormForEntity<
    ValuesOfFormOfPrototype,
    DtoOfSummaryOfPrototype,
    FieldOfFormOfPrototype
  >({
    allowedFields:
      mode === "create" ? FIELDS_OF_FORM_OF_PROTOTYPE : FIELDS_OF_FORM_OF_PROTOTYPE_FOR_EDIT,
    defaultValues,
    getServerFieldError: (error) =>
      error instanceof ErrorFromPrototypeApi
        ? { field: error.field ?? null, message: error.message }
        : null,
    mode,
    namesOfEntity: DEFINITION_OF_PROTOTYPE.names,
    onSuccess,
    submit,
    validator: SCHEMA_OF_FORM_OF_PROTOTYPE,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        breadcrumbs={breadcrumbs}
        mode={mode}
        namesOfEntity={DEFINITION_OF_PROTOTYPE.names}
        onCancel={onCancel}
        subtitle={
          mode === "create"
            ? "Add a Ludii description to create a new game prototype."
            : "Update the prototype's name, notes, and Ludii source filename."
        }
      >
        <FieldsOfFormOfPrototype form={form} mode={mode} />
      </form.FormOfEntity>
    </form.AppForm>
  );
};

export { FormOfPrototype };
