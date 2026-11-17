import { type ChangeEvent, useId } from "react";
import {
  Controller,
  type FieldPath,
  type SubmitHandler,
  type UseFormReturn,
} from "react-hook-form";

import { ButtonsContainer } from "@/components/page/buttons-container";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { graphemeCount } from "@/lib/graphemes";

import type {
  FormValuesOfNameAndDescription,
  RulesOfNameAndDescription,
} from "../schemas/name-and-description-schema";

interface PropsOfNameAndDescriptionFields {
  form: UseFormReturn<FormValuesOfNameAndDescription>;
  isSubmitDisabled?: boolean;
  onCancel?: () => Promise<void> | void;
  onSubmit: SubmitHandler<FormValuesOfNameAndDescription>;
  rules: RulesOfNameAndDescription;
  submitLabel: string;
  submittingLabel: string;
}

const NameAndDescriptionFields = ({
  form,
  isSubmitDisabled = false,
  onCancel,
  onSubmit,
  rules,
  submitLabel,
  submittingLabel,
}: PropsOfNameAndDescriptionFields) => {
  const id = useId();
  const formId = `${id}-entity-form`;
  const nameFieldId = `${id}-name`;
  const descriptionFieldId = `${id}-description`;
  const { isSubmitting } = form.formState;

  const clearServerError =
    <TEvent,>(
      fieldName: FieldPath<FormValuesOfNameAndDescription>,
      onChange: (event: TEvent) => void,
    ) =>
    (event: TEvent) => {
      onChange(event);

      if (form.getFieldState(fieldName).error?.type === "server") {
        form.clearErrors(fieldName);
      }
    };

  return (
    <form
      aria-busy={isSubmitting}
      id={formId}
      onSubmit={form.handleSubmit(onSubmit)}
    >
      <FieldGroup>
        <Controller<FormValuesOfNameAndDescription, "name">
          control={form.control}
          name="name"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldContent>
                <FieldLabel htmlFor={nameFieldId}>Name</FieldLabel>
              </FieldContent>
              <Input
                {...field}
                aria-invalid={fieldState.invalid}
                autoComplete="off"
                id={nameFieldId}
                onChange={clearServerError<ChangeEvent<HTMLInputElement>>(
                  "name",
                  field.onChange,
                )}
                placeholder="Chess"
                type="text"
                value={field.value}
              />
              {fieldState.invalid ? (
                <FieldError errors={[fieldState.error]} />
              ) : null}
            </Field>
          )}
        />
        <Controller<FormValuesOfNameAndDescription, "description">
          control={form.control}
          name="description"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldContent>
                <FieldLabel htmlFor={descriptionFieldId}>
                  Description
                </FieldLabel>
              </FieldContent>
              <InputGroup>
                <InputGroupTextarea
                  {...field}
                  aria-invalid={fieldState.invalid}
                  id={descriptionFieldId}
                  onChange={clearServerError<ChangeEvent<HTMLTextAreaElement>>(
                    "description",
                    field.onChange,
                  )}
                  placeholder={
                    "Tabletop game for 2 players, on a square board of 8x8 slots. " +
                    "Each player has a specific set of pieces."
                  }
                  rows={4}
                  value={field.value}
                />
                <InputGroupAddon align="block-end">
                  <InputGroupText className="tabular-nums">
                    {graphemeCount(field.value)}/
                    {rules.description.maxGraphemes} characters
                  </InputGroupText>
                </InputGroupAddon>
              </InputGroup>
              {fieldState.invalid ? (
                <FieldError errors={[fieldState.error]} />
              ) : null}
            </Field>
          )}
        />
        <Field className="grid grid-flow-col" orientation="horizontal">
          <ButtonsContainer>
            {onCancel ? (
              <Button
                disabled={isSubmitting}
                onClick={onCancel}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
            ) : null}
            <Button
              disabled={isSubmitting}
              onClick={() => {
                form.reset();
              }}
              type="button"
              variant="outline"
            >
              Reset
            </Button>
            <Button
              disabled={isSubmitting || isSubmitDisabled}
              form={formId}
              type="submit"
            >
              {isSubmitting ? submittingLabel : submitLabel}
            </Button>
          </ButtonsContainer>
        </Field>
      </FieldGroup>
    </form>
  );
};

export type { PropsOfNameAndDescriptionFields };
export { NameAndDescriptionFields };
