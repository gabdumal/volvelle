import { useId } from "react";
import {
  Controller,
  type SubmitHandler,
  type UseFormReturn,
} from "react-hook-form";

import type { ProjectFormValues } from "@/features/projects/schemas/project-form.schema";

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
import { definitionsOfProject } from "@/features/projects/lib/definitions";
import { graphemeCount } from "@/lib/graphemes";

interface PropsOfProjectFormFields {
  form: UseFormReturn<ProjectFormValues>;
  isSubmitDisabled?: boolean;
  onCancel?: () => Promise<void> | void;
  onSubmit: SubmitHandler<ProjectFormValues>;
  submitLabel: string;
  submittingLabel: string;
}

const nameFieldName = definitionsOfProject.entity.fields.name.name;
const descriptionFieldName =
  definitionsOfProject.entity.fields.description.name;

const ProjectFormFields = ({
  form,
  isSubmitDisabled = false,
  onCancel,
  onSubmit,
  submitLabel,
  submittingLabel,
}: PropsOfProjectFormFields) => {
  const id = useId();
  const formId = `${id}-project-form`;
  const nameFieldId = `${id}-${nameFieldName}`;
  const descriptionFieldId = `${id}-${descriptionFieldName}`;
  const { isSubmitting } = form.formState;

  return (
    <form
      aria-busy={isSubmitting}
      id={formId}
      onSubmit={form.handleSubmit(onSubmit)}
    >
      <FieldGroup>
        <Controller
          control={form.control}
          name={nameFieldName}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldContent>
                <FieldLabel htmlFor={nameFieldId}>Name</FieldLabel>
                <FieldDescription>
                  Choose a unique name for your{" "}
                  {definitionsOfProject.entity.name.singular}.
                </FieldDescription>
              </FieldContent>
              <Input
                {...field}
                aria-invalid={fieldState.invalid}
                autoComplete="off"
                id={nameFieldId}
                onChange={(event) => {
                  field.onChange(event);
                  if (fieldState.error?.type === "server") {
                    form.clearErrors(nameFieldName);
                  }
                }}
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
          name={descriptionFieldName}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldContent>
                <FieldLabel htmlFor={descriptionFieldId}>
                  Description
                </FieldLabel>
                <FieldDescription>
                  Describe your {definitionsOfProject.entity.name.singular}.
                </FieldDescription>
              </FieldContent>
              <InputGroup>
                <InputGroupTextarea
                  {...field}
                  aria-invalid={fieldState.invalid}
                  id={descriptionFieldId}
                  onChange={(event) => {
                    field.onChange(event);
                    if (fieldState.error?.type === "server") {
                      form.clearErrors(descriptionFieldName);
                    }
                  }}
                  placeholder="Tabletop game for 2 players, on a square board of 8x8 slots. Each player has a specific set of pieces."
                  rows={4}
                />
                <InputGroupAddon align="block-end">
                  <InputGroupText className="tabular-nums">
                    {graphemeCount(field.value)}/
                    {
                      definitionsOfProject.entity.fields.description
                        .maxGraphemes
                    }{" "}
                    characters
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

export type { PropsOfProjectFormFields };
export { ProjectFormFields };
