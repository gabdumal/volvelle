import type { DeepKeys } from "@tanstack/react-form";

import type { NamesOfEntity } from "@/shared/lib/entity";

import {
  type ErrorFromServerFieldOfFormOfEntity,
  applyErrorFromServerField,
} from "@/shared/forms/errors-from-server-fields";
import {
  type ModeOfFormForEntity,
  addErrorNotificationOfFormForEntity,
  addNavigationErrorNotificationOfFormForEntity,
  addSuccessNotificationOfFormForEntity,
} from "@/shared/forms/notifications-of-form-for-entity";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfCreateOnSubmitOfFormForEntity<
  TValues,
  TEntity,
  TField extends DeepKeys<TValues> & string,
> {
  allowedFields: readonly TField[];
  getNameOfRecord: (entity: TEntity) => string;
  getServerFieldError?: (error: unknown) => null | ErrorFromServerFieldOfFormOfEntity;
  mode: ModeOfFormForEntity;
  namesOfEntity: NamesOfEntity;
  onSuccess: (entity: TEntity) => Promise<unknown>;
  submit: (value: TValues) => Promise<TEntity>;
}

interface ArgsOfSubmitOfFormForEntity<TValues, TField extends string> {
  setFieldError: (field: TField, message: string) => void;
  value: TValues;
}

type ResultOfEntitySubmission<TEntity> =
  | { entity: TEntity; status: "success" }
  | { status: "failure" };

const submitEntityOfFormForEntity = async <
  TValues,
  TEntity,
  TField extends DeepKeys<TValues> & string,
>(
  props: PropsOfCreateOnSubmitOfFormForEntity<TValues, TEntity, TField>,
  { setFieldError, value }: ArgsOfSubmitOfFormForEntity<TValues, TField>,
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
        return { status: "failure" };
      }
    }

    addErrorNotificationOfFormForEntity({
      description: getMessageOfError(error, "An unexpected error occurred. Please try again."),
      mode: props.mode,
      namesOfEntity: props.namesOfEntity,
    });

    return { status: "failure" };
  }
};

const createOnSubmitOfFormForEntity =
  <TValues, TEntity, TField extends DeepKeys<TValues> & string>(
    props: PropsOfCreateOnSubmitOfFormForEntity<TValues, TEntity, TField>,
  ) =>
  async ({ setFieldError, value }: ArgsOfSubmitOfFormForEntity<TValues, TField>): Promise<void> => {
    const submission = await submitEntityOfFormForEntity(props, { setFieldError, value });

    if (submission.status === "failure") {
      return;
    }

    const { entity } = submission;
    const nameOfRecord = props.getNameOfRecord(entity);

    try {
      await props.onSuccess(entity);
    } catch {
      addNavigationErrorNotificationOfFormForEntity({
        mode: props.mode,
        nameOfRecord,
        namesOfEntity: props.namesOfEntity,
      });
      return;
    }

    addSuccessNotificationOfFormForEntity({
      mode: props.mode,
      nameOfRecord,
      namesOfEntity: props.namesOfEntity,
    });
  };

export { createOnSubmitOfFormForEntity };
