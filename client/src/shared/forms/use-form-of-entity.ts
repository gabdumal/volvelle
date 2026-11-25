import type { DeepKeys, StandardSchemaV1 } from "@tanstack/react-form";

import type { ModeOfFormOfEntity } from "@/shared/forms/messages-of-form-of-entity";
import type { ServerFieldErrorOfFormOfEntity } from "@/shared/forms/server-field-errors";
import type { NamesOfEntity } from "@/shared/lib/entity";

import { useAppForm } from "@/shared/forms/create-app-form";
import { createOnSubmitOfFormOfEntity } from "@/shared/forms/create-on-submit-of-form-of-entity";

interface PropsOfUseFormOfEntity<
  TValues extends object,
  TEntity extends { name: string },
  TField extends DeepKeys<TValues> & string,
> {
  allowedFields: readonly TField[];
  defaultValues: TValues;
  getServerFieldError: (error: unknown) => null | ServerFieldErrorOfFormOfEntity;
  mode: ModeOfFormOfEntity;
  namesOfEntity: NamesOfEntity;
  onSuccess: (entity: TEntity) => Promise<unknown>;
  submit: (value: TValues) => Promise<TEntity>;
  validator: StandardSchemaV1<TValues, unknown>;
}

const useFormOfEntity = <
  TValues extends object,
  TEntity extends { name: string },
  TField extends DeepKeys<TValues> & string,
>({
  allowedFields,
  defaultValues,
  getServerFieldError,
  mode,
  namesOfEntity,
  onSuccess,
  submit,
  validator,
}: PropsOfUseFormOfEntity<TValues, TEntity, TField>) => {
  const handleSubmit = createOnSubmitOfFormOfEntity<TValues, TEntity, TField>({
    allowedFields,
    getServerFieldError,
    mode,
    namesOfEntity,
    onSuccess,
    submit,
  });
  const form = useAppForm({
    defaultValues,
    onSubmit: async ({ formApi, value }) => {
      await handleSubmit({
        setFieldError: (field, message) => {
          formApi.setFieldMeta(field, (previous) => ({
            ...previous,
            errorMap: { ...previous.errorMap, onServer: message },
          }));
        },
        value,
      });
    },
    validators: { onSubmit: validator },
  });

  return form;
};

export { useFormOfEntity };
export type { PropsOfUseFormOfEntity };
