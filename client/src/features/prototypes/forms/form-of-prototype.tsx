import type { DtoOfSummaryOfPrototype } from "@/shared/api/generated/prototypes/commands";

import { ErrorFromPrototypeApi } from "@/features/prototypes/data-access/api-of-prototype";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/data-access/definition-of-prototype";
import {
  FIELDS_OF_FORM_OF_PROTOTYPE,
  FIELDS_OF_FORM_OF_PROTOTYPE_FOR_EDIT,
  type FieldOfFormOfPrototype,
  FieldsOfFormOfPrototype,
} from "@/features/prototypes/forms/fields/fields-of-form-of-prototype";
import {
  SCHEMA_OF_FORM_OF_PROTOTYPE,
  type ValuesOfFormOfPrototype,
} from "@/features/prototypes/forms/schemas/schema-of-form-of-prototype";
import { useFormForEntity } from "@/shared/forms/use-form-for-entity";

interface PropsOfFormOfPrototype {
  defaultValues: ValuesOfFormOfPrototype;
  mode: "create" | "edit";
  onCancel: () => Promise<unknown>;
  onSuccess: (prototype: DtoOfSummaryOfPrototype) => Promise<unknown>;
  submit: (values: ValuesOfFormOfPrototype) => Promise<DtoOfSummaryOfPrototype>;
}

const FormOfPrototype = ({
  defaultValues,
  mode,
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
    getNameOfRecord: (prototype) => prototype.name,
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
      <form.FormForEntity
        mode={mode}
        namesOfEntity={DEFINITION_OF_PROTOTYPE.names}
        onCancel={onCancel}
      >
        <FieldsOfFormOfPrototype form={form} mode={mode} />
      </form.FormForEntity>
    </form.AppForm>
  );
};

export { FormOfPrototype };
