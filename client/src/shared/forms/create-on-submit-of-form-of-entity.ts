import type { DeepKeys } from "@tanstack/react-form";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { reportError } from "@/shared/diagnostics/report-error";
import {
  type ErrorFromServerFieldOfFormOfEntity,
  applyErrorFromServerField,
} from "@/shared/forms/errors-from-server-fields";
import {
  type ModeOfFormOfEntity,
  addNavigationErrorNotificationOfFormOfEntity,
  addSuccessNotificationOfFormOfEntity,
} from "@/shared/forms/notifications-of-form-of-entity";

interface PropsOfCreateOnSubmitOfFormOfEntity<
  TValues,
  TEntity,
  TField extends DeepKeys<TValues> & string,
> {
  allowedFields: readonly TField[];
  getNameOfRecord: (entity: TEntity) => string;
  getServerFieldError?: (error: unknown) => null | ErrorFromServerFieldOfFormOfEntity;
  mode: ModeOfFormOfEntity;
  namesOfEntity: NamesOfEntity;
  onSuccess: (entity: TEntity) => Promise<unknown>;
  shouldNotifySuccess?: (entity: TEntity) => boolean;
  submit: (value: TValues) => Promise<TEntity>;
}

interface ArgsOfSubmitOfFormOfEntity<TValues, TField extends string> {
  setFieldError: (field: TField, message: string) => void;
  value: TValues;
}

type ResultOfEntitySubmission<TEntity> =
  | { entity: TEntity; status: "success" }
  | { status: "field-error" }
  | { error: unknown; status: "failure" };

const submitEntityOfFormOfEntity = async <
  TValues,
  TEntity,
  TField extends DeepKeys<TValues> & string,
>(
  props: PropsOfCreateOnSubmitOfFormOfEntity<TValues, TEntity, TField>,
  { setFieldError, value }: ArgsOfSubmitOfFormOfEntity<TValues, TField>,
): Promise<ResultOfEntitySubmission<TEntity>> => {
  try {
    const entity = await props.submit(value);

    return { entity, status: "success" };
  } catch (error: unknown) {
    const serverFieldError = props.getServerFieldError?.(error) ?? null;

    if (serverFieldError !== null) {
      const hasFieldError = applyErrorFromServerField({
        allowedFields: props.allowedFields,
        field: serverFieldError.field,
        message: serverFieldError.message,
        setFieldError,
      });

      if (hasFieldError) {
        return { status: "field-error" };
      }
    }

    return { error, status: "failure" };
  }
};

const createOnSubmitOfFormOfEntity =
  <TValues, TEntity, TField extends DeepKeys<TValues> & string>(
    props: PropsOfCreateOnSubmitOfFormOfEntity<TValues, TEntity, TField>,
  ) =>
  async ({ setFieldError, value }: ArgsOfSubmitOfFormOfEntity<TValues, TField>): Promise<void> => {
    const submission = await submitEntityOfFormOfEntity(props, { setFieldError, value });

    if (submission.status === "field-error") {
      return;
    }

    if (submission.status === "failure") {
      throw submission.error;
    }

    const { entity } = submission;
    const nameOfRecord = props.getNameOfRecord(entity);

    try {
      await props.onSuccess(entity);
    } catch (navigationError: unknown) {
      reportError(navigationError, {
        boundary: "feedback",
        component: "createOnSubmitOfFormOfEntity",
        operation: `navigate after ${props.mode} succeeded`,
        resource: props.namesOfEntity.singular,
      });
      addNavigationErrorNotificationOfFormOfEntity({
        mode: props.mode,
        nameOfRecord,
        namesOfEntity: props.namesOfEntity,
      });
      return;
    }

    const shouldNotifySuccess = props.shouldNotifySuccess?.(entity) ?? true;

    if (shouldNotifySuccess) {
      addSuccessNotificationOfFormOfEntity({
        mode: props.mode,
        nameOfRecord,
        namesOfEntity: props.namesOfEntity,
      });
    }
  };

export { createOnSubmitOfFormOfEntity };
