import type { DeepKeys } from "@tanstack/react-form";

import type { NamesOfEntity } from "@/shared/lib/entity";

import {
  type ModeOfFormForEntity,
  addErrorToastOfFormForEntity,
  addNavigationErrorToastOfFormForEntity,
  addSuccessToastOfFormForEntity,
} from "@/shared/forms/messages-of-form-for-entity";
import {
  type ServerFieldErrorOfFormOfEntity,
  applyServerFieldError,
} from "@/shared/forms/server-field-errors";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfCreateOnSubmitOfFormForEntity<
  TValues,
  TEntity extends { name: string },
  TField extends DeepKeys<TValues> & string,
> {
  allowedFields: readonly TField[];
  getServerFieldError: (error: unknown) => null | ServerFieldErrorOfFormOfEntity;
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
  TEntity extends { name: string },
  TField extends DeepKeys<TValues> & string,
>(
  props: PropsOfCreateOnSubmitOfFormForEntity<TValues, TEntity, TField>,
  { setFieldError, value }: ArgsOfSubmitOfFormForEntity<TValues, TField>,
): Promise<ResultOfEntitySubmission<TEntity>> => {
  try {
    const entity = await props.submit(value);

    return { entity, status: "success" };
  } catch (error: unknown) {
    const serverFieldError = props.getServerFieldError(error);

    if (serverFieldError !== null) {
      const hasFieldError = applyServerFieldError({
        allowedFields: props.allowedFields,
        field: serverFieldError.field,
        message: serverFieldError.message,
        setFieldError,
      });

      if (hasFieldError) {
        return { status: "failure" };
      }
    }

    addErrorToastOfFormForEntity({
      description: getMessageOfError(error, "An unexpected error occurred. Please try again."),
      mode: props.mode,
      namesOfEntity: props.namesOfEntity,
    });

    return { status: "failure" };
  }
};

const createOnSubmitOfFormForEntity =
  <TValues, TEntity extends { name: string }, TField extends DeepKeys<TValues> & string>(
    props: PropsOfCreateOnSubmitOfFormForEntity<TValues, TEntity, TField>,
  ) =>
  async ({ setFieldError, value }: ArgsOfSubmitOfFormForEntity<TValues, TField>): Promise<void> => {
    const submission = await submitEntityOfFormForEntity(props, { setFieldError, value });

    if (submission.status === "failure") {
      return;
    }

    const { entity } = submission;

    try {
      await props.onSuccess(entity);
    } catch {
      addNavigationErrorToastOfFormForEntity({
        mode: props.mode,
        nameOfRecord: entity.name,
        namesOfEntity: props.namesOfEntity,
      });
      return;
    }

    addSuccessToastOfFormForEntity({
      mode: props.mode,
      nameOfRecord: entity.name,
      namesOfEntity: props.namesOfEntity,
    });
  };

export { createOnSubmitOfFormForEntity };
