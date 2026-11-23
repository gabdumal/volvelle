import type { DeepKeys, StandardSchemaV1 } from "@tanstack/react-form";

import { useNavigate } from "@tanstack/react-router";

import type { RouteRegistry } from "@/app/router/route-registry";
import type { DefinitionOfEntity } from "@/entities/definition-of-entity";
import type { ModeOfFormOfEntity } from "@/shared/forms/messages-of-form-of-entity";
import type { ServerFieldErrorOfFormOfEntity } from "@/shared/forms/server-field-errors";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { useAppForm } from "@/shared/forms/create-app-form";
import { createOnSubmitOfFormOfEntity } from "@/shared/forms/create-on-submit-of-form-of-entity";

interface ArgsOfNavigateOnSuccessOfFormOfEntity<TEntity> {
  entity: TEntity;
  navigate: ReturnType<typeof useNavigate>;
  routeRegistry: RouteRegistry;
}

interface PropsOfUseFormOfEntity<
  TValues extends object,
  TEntity extends { name: string },
  TField extends DeepKeys<TValues> & string,
> {
  allowedFields: readonly TField[];
  defaultValues: TValues;
  definition: DefinitionOfEntity;
  getServerFieldError: (error: unknown) => null | ServerFieldErrorOfFormOfEntity;
  mode: ModeOfFormOfEntity;
  navigateOnSuccess: (args: ArgsOfNavigateOnSuccessOfFormOfEntity<TEntity>) => Promise<unknown>;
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
  definition,
  getServerFieldError,
  mode,
  navigateOnSuccess,
  submit,
  validator,
}: PropsOfUseFormOfEntity<TValues, TEntity, TField>) => {
  const navigate = useNavigate();
  const routeRegistry = useRouteRegistry();

  const form = useAppForm<
    TValues,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    StandardSchemaV1<TValues, unknown>,
    undefined,
    undefined,
    undefined,
    undefined,
    never
  >({
    defaultValues,
    onSubmit: createOnSubmitOfFormOfEntity<TValues, TEntity, TField>({
      allowedFields,
      definition,
      getServerFieldError,
      mode,
      navigateOnSuccess: async (entity) =>
        await navigateOnSuccess({ entity, navigate, routeRegistry }),
      setFieldError: (field, message) => {
        form.setFieldMeta(field, (previous) => ({
          ...previous,
          errorMap: { ...previous.errorMap, onServer: message },
        }));
      },
      submit,
    }),
    validators: { onSubmit: validator },
  });

  return form;
};

export { useFormOfEntity };
export type { ArgsOfNavigateOnSuccessOfFormOfEntity, PropsOfUseFormOfEntity };
