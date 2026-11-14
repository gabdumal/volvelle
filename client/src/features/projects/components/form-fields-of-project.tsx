import { useId } from "react";
import {
  Controller,
  type SubmitHandler,
  type UseFormReturn,
} from "react-hook-form";

import type { FieldOfProject } from "@/shared/api/tauri";

import { ButtonsContainer } from "@/components/page/buttons-container";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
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

import type { FormValuesOfProject } from "../schemas/form-schema-of-project";

import { rulesOfProject } from "../domain/rules-of-project";
import { presentationOfProject } from "../presentation/presentation-of-project";

interface PropsOfFormFieldsOfProject {
  form: UseFormReturn<FormValuesOfProject>;
  isSubmitDisabled?: boolean;
  onCancel?: () => Promise<void> | void;
  onSubmit: SubmitHandler<FormValuesOfProject>;
  submitLabel: string;
  submittingLabel: string;
}

const nameFieldOfProject = "name" satisfies FieldOfProject;
const descriptionFieldOfProject = "description" satisfies FieldOfProject;

const FormFieldsOfProject = ({
  form,
  isSubmitDisabled = false,
  onCancel,
  onSubmit,
  submitLabel,
  submittingLabel,
}: PropsOfFormFieldsOfProject) => {
  const id = useId();
  const formId = `${id}-project-form`;
  const nameFieldId = `${id}-${nameFieldOfProject}`;
  const descriptionFieldId = `${id}-${descriptionFieldOfProject}`;
  const { isSubmitting } = form.formState;
  const handleFieldChange =
    <T,>(fieldName: FieldOfProject, onChange: (value: T) => void) =>
    (value: T) => {
      onChange(value);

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
        <Controller
          control={form.control}
          name={nameFieldOfProject}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldContent>
                <FieldLabel htmlFor={nameFieldId}>Name</FieldLabel>
                <FieldDescription>
                  Choose a unique name for your{" "}
                  {presentationOfProject.entity.name.singular}.
                </FieldDescription>
              </FieldContent>
              <Input
                {...field}
                aria-invalid={fieldState.invalid}
                autoComplete="off"
                id={nameFieldId}
                onChange={handleFieldChange(nameFieldOfProject, field.onChange)}
                placeholder="Chess"
                type="text"
              />
              {fieldState.invalid ? (
                <FieldError errors={[fieldState.error]} />
              ) : null}
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name={descriptionFieldOfProject}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldContent>
                <FieldLabel htmlFor={descriptionFieldId}>
                  Description
                </FieldLabel>
                <FieldDescription>
                  Describe your {presentationOfProject.entity.name.singular}.
                </FieldDescription>
              </FieldContent>
              <InputGroup>
                <InputGroupTextarea
                  {...field}
                  aria-invalid={fieldState.invalid}
                  id={descriptionFieldId}
                  onChange={handleFieldChange(
                    descriptionFieldOfProject,
                    field.onChange,
                  )}
                  placeholder={
                    "Tabletop game for 2 players, on a square board of 8x8 slots. " +
                    "Each player has a specific set of pieces."
                  }
                  rows={4}
                />
                <InputGroupAddon align="block-end">
                  <InputGroupText className="tabular-nums">
                    {graphemeCount(field.value)}/
                    {rulesOfProject.description.maxGraphemes} characters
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

export type { PropsOfFormFieldsOfProject };
export { FormFieldsOfProject };
