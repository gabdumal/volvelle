import type { PropsWithChildren, SubmitEvent } from "react";

import type { ModeOfFormOfEntity } from "@/shared/forms/messages-of-form-of-entity";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import { ButtonsContainer } from "@/shared/components/layout/buttons-container";
import { Page } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";
import { Field, FieldGroup } from "@/shared/components/ui/field";
import { toast } from "@/shared/components/ui/toast";
import { useFormContext } from "@/shared/forms/form-context";
import { getMessageOfError } from "@/shared/lib/errors";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfFormOfEntity extends PropsWithChildren {
  definition: DefinitionOfEntity;
  mode: ModeOfFormOfEntity;
  subtitle: string;
}

const getTitleOfFormOfEntity = (
  definition: DefinitionOfEntity,
  mode: ModeOfFormOfEntity,
): string => {
  const action = mode === "create" ? "Create" : "Edit";

  return `${action} ${capitalizeFirst(getNameOfEntity(definition))}`;
};

const FormOfEntity = ({ children, definition, mode, subtitle }: PropsOfFormOfEntity) => {
  const form = useFormContext();
  const title = getTitleOfFormOfEntity(definition, mode);

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    form.handleSubmit().catch((error: unknown) => {
      toast.add({
        description: getMessageOfError(
          error,
          "An unexpected error occurred while submitting the form. Please try again.",
        ),
        title: "Form submission failed",
        type: "error",
      });
    });
  };

  return (
    <Page subtitle={subtitle} title={title}>
      <form.Subscribe
        selector={(state) => ({ isDirty: state.isDirty, isSubmitting: state.isSubmitting })}
      >
        {(state) => {
          let label = mode === "create" ? "Create" : "Save";

          if (state.isSubmitting) {
            label = mode === "create" ? "Creating..." : "Saving...";
          }

          const isDisabled = state.isSubmitting || (mode === "edit" && !state.isDirty);

          return (
            <form aria-busy={state.isSubmitting} className="w-full" onSubmit={handleSubmit}>
              <FieldGroup>
                {children}
                <Field className="grid grid-flow-col" orientation="horizontal">
                  <ButtonsContainer>
                    <Button disabled={isDisabled} type="submit">
                      {label}
                    </Button>
                  </ButtonsContainer>
                </Field>
              </FieldGroup>
            </form>
          );
        }}
      </form.Subscribe>
    </Page>
  );
};

export { FormOfEntity };
export type { PropsOfFormOfEntity };
