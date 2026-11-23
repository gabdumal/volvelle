import type { DefinitionOfEntity } from "@/entities/definition-of-entity";

import {
  type ModeOfFormOfEntity,
  addErrorToastOfFormOfEntity,
  addNavigationErrorToastOfFormOfEntity,
  addSuccessToastOfFormOfEntity,
} from "@/shared/forms/messages-of-form-of-entity";
import {
  type ServerFieldErrorOfFormOfEntity,
  applyServerFieldError,
} from "@/shared/forms/server-field-errors";

interface PropsOfCreateOnSubmitOfFormOfEntity<
  TValues,
  TEntity extends { name: string },
  TField extends string,
> {
  allowedFields: readonly TField[];
  definition: DefinitionOfEntity;
  getServerFieldError: (error: unknown) => null | ServerFieldErrorOfFormOfEntity;
  mode: ModeOfFormOfEntity;
  navigateOnSuccess: (entity: TEntity) => Promise<unknown>;
  setFieldError: (field: TField, message: string) => void;
  submit: (value: TValues) => Promise<TEntity>;
}

interface ArgsOfOnSubmitOfFormOfEntity<TValues> {
  value: TValues;
}

const createOnSubmitOfFormOfEntity =
  <TValues, TEntity extends { name: string }, TField extends string>(
    props: PropsOfCreateOnSubmitOfFormOfEntity<TValues, TEntity, TField>,
  ) =>
  async ({ value }: ArgsOfOnSubmitOfFormOfEntity<TValues>): Promise<void> => {
    const submission = await Promise.resolve()
      .then(async () => await props.submit(value))
      .then(
        (entity) => ({ entity, status: "success" as const }),
        (error: unknown) => ({ error, status: "error" as const }),
      );

    if (submission.status === "error") {
      const serverFieldError = props.getServerFieldError(submission.error);

      if (serverFieldError !== null) {
        const hasFieldError = applyServerFieldError({
          allowedFields: props.allowedFields,
          field: serverFieldError.field,
          message: serverFieldError.message,
          setFieldError: props.setFieldError,
        });

        if (hasFieldError) {
          return;
        }
      }

      addErrorToastOfFormOfEntity({
        definition: props.definition,
        error: submission.error,
        mode: props.mode,
      });
      return;
    }

    const { entity } = submission;
    const navigationSucceeded = await Promise.resolve()
      .then(async () => await props.navigateOnSuccess(entity))
      .then(
        () => true,
        () => false,
      );

    if (!navigationSucceeded) {
      addNavigationErrorToastOfFormOfEntity({
        definition: props.definition,
        mode: props.mode,
        nameOfRecord: entity.name,
      });
      return;
    }

    addSuccessToastOfFormOfEntity({
      definition: props.definition,
      mode: props.mode,
      nameOfRecord: entity.name,
    });
  };

export { createOnSubmitOfFormOfEntity };
export type { PropsOfCreateOnSubmitOfFormOfEntity };
