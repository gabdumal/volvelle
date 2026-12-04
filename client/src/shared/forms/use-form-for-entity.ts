import type { DeepKeys, StandardSchemaV1 } from "@tanstack/react-form";

import type { ErrorFromServerFieldOfFormOfEntity } from "@/shared/forms/errors-from-server-fields";
import type { ModeOfFormForEntity } from "@/shared/forms/notifications-of-form-for-entity";
import type { NamesOfEntity } from "@/shared/lib/entity";

import { createOnSubmitOfFormForEntity } from "@/shared/forms/create-on-submit-of-form-for-entity";
import { useAppForm } from "@/shared/forms/hooks-of-app-form";

interface PropsOfUseFormForEntity<
  TValues extends object,
  TEntity,
  TField extends DeepKeys<TValues> & string,
> {
  allowedFields: readonly TField[];
  defaultValues: TValues;
  getNameOfRecord: (entity: TEntity) => string;
  getServerFieldError?: (error: unknown) => null | ErrorFromServerFieldOfFormOfEntity;
  mode: ModeOfFormForEntity;
  namesOfEntity: NamesOfEntity;
  onSuccess: (entity: TEntity) => Promise<unknown>;
  submit: (value: TValues) => Promise<TEntity>;
  validator: StandardSchemaV1<TValues, unknown>;
}

const useFormForEntity = <
  TValues extends object,
  TEntity,
  TField extends DeepKeys<TValues> & string,
>({
  allowedFields,
  defaultValues,
  getNameOfRecord,
  getServerFieldError,
  mode,
  namesOfEntity,
  onSuccess,
  submit,
  validator,
}: PropsOfUseFormForEntity<TValues, TEntity, TField>) => {
  const handleSubmit = createOnSubmitOfFormForEntity<TValues, TEntity, TField>({
    allowedFields,
    getNameOfRecord,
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

export { useFormForEntity };
export type { PropsOfUseFormForEntity };
