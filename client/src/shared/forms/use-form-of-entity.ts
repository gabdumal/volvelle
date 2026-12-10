import type { DeepKeys, StandardSchemaV1 } from "@tanstack/react-form";

import type { ErrorFromServerFieldOfFormOfEntity } from "@/shared/forms/errors-from-server-fields";
import type { ModeOfFormOfEntity } from "@/shared/forms/notifications-of-form-of-entity";
import type { NamesOfEntity } from "@/shared/lib/entity";

import { createOnSubmitOfFormOfEntity } from "@/shared/forms/create-on-submit-of-form-of-entity";
import { useAppForm } from "@/shared/forms/hooks-of-app-form";

interface PropsOfUseFormOfEntity<
  TValues extends object,
  TEntity,
  TField extends DeepKeys<TValues> & string,
> {
  allowedFields: readonly TField[];
  defaultValues: TValues;
  getNameOfRecord: (entity: TEntity) => string;
  getServerFieldError?: (error: unknown) => null | ErrorFromServerFieldOfFormOfEntity;
  mode: ModeOfFormOfEntity;
  namesOfEntity: NamesOfEntity;
  onSuccess: (entity: TEntity) => Promise<unknown>;
  shouldNotifySuccess?: (entity: TEntity) => boolean;
  submit: (value: TValues) => Promise<TEntity>;
  validator: StandardSchemaV1<TValues, unknown>;
}

const useFormOfEntity = <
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
  shouldNotifySuccess,
  submit,
  validator,
}: PropsOfUseFormOfEntity<TValues, TEntity, TField>) => {
  const handleSubmit = createOnSubmitOfFormOfEntity<TValues, TEntity, TField>({
    allowedFields,
    getNameOfRecord,
    getServerFieldError,
    mode,
    namesOfEntity,
    onSuccess,
    shouldNotifySuccess,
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
