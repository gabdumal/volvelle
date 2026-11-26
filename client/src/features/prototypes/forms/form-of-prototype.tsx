import type { ReactNode } from "react";

import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { ApiErrorOfPrototype } from "@/features/prototypes/api/prototype.api";
import {
  FIELDS_OF_FORM_OF_PROTOTYPE,
  FIELDS_OF_FORM_OF_PROTOTYPE_FOR_EDIT,
  type FieldOfFormOfPrototype,
  FieldsOfFormOfPrototype,
} from "@/features/prototypes/forms/fields-of-form-of-prototype";
import {
  DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  VALIDATOR_OF_FORM_OF_PROTOTYPE,
  type ValuesOfFormOfPrototype,
} from "@/features/prototypes/forms/form-of-prototype.schema";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/prototype.definition";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";

interface PropsOfFormOfPrototype {
  breadcrumbs?: ReactNode;
  defaultValues?: ValuesOfFormOfPrototype;
  mode?: "create" | "edit";
  onSuccess: (prototype: DtoOfSummaryOfPrototype) => Promise<unknown>;
  submit: (values: ValuesOfFormOfPrototype) => Promise<DtoOfSummaryOfPrototype>;
}

const FormOfPrototype = ({
  breadcrumbs,
  defaultValues = DEFAULT_VALUES_OF_FORM_OF_PROTOTYPE,
  mode = "create",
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
      error instanceof ApiErrorOfPrototype
        ? { field: error.field ?? null, message: error.message }
        : null,
    mode,
    namesOfEntity: DEFINITION_OF_PROTOTYPE.names,
    onSuccess,
    submit,
    validator: VALIDATOR_OF_FORM_OF_PROTOTYPE,
  });

  return (
    <form.AppForm>
      <form.FormOfEntity
        breadcrumbs={breadcrumbs}
        mode={mode}
        namesOfEntity={DEFINITION_OF_PROTOTYPE.names}
        subtitle={
          mode === "create"
            ? "Add a Ludii description to create a new game prototype."
            : "Update the prototype's name and notes. Its Ludii description will remain unchanged."
        }
      >
        <FieldsOfFormOfPrototype form={form} mode={mode} />
      </form.FormOfEntity>
    </form.AppForm>
  );
};

export { FormOfPrototype };
