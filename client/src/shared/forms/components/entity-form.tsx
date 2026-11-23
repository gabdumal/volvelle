import type { PropsWithChildren, SubmitEvent } from "react";

import { ButtonsContainer } from "@shared/components/layout/buttons-container";
import { Button } from "@shared/components/ui/button";
import { Field, FieldGroup } from "@shared/components/ui/field";
import { toast } from "@shared/components/ui/toast";
import { useFormContext } from "@shared/forms/form-context";
import { getMessageOfError } from "@shared/lib/errors";

interface PropsOfEntityForm extends PropsWithChildren {
  mode: "create" | "edit";
}

const EntityForm = ({ children, mode }: PropsOfEntityForm) => {
  const form = useFormContext();

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    form.handleSubmit().catch((error: unknown) => {
      toast.add({
        description: getMessageOfError(error, "An unexpected error occurred."),
        title: "Form submission failed",
        type: "error",
      });
    });
  };

  return (
    <form.Subscribe
      selector={(state) => ({ isDirty: state.isDirty, isSubmitting: state.isSubmitting })}
    >
      {(state) => {
        let label = mode === "create" ? "Create" : "Save changes";

        if (state.isSubmitting) {
          label = mode === "create" ? "Creating..." : "Saving...";
        }

        const isDisabled = state.isSubmitting || (mode === "edit" && !state.isDirty);

        return (
          <form aria-busy={state.isSubmitting} onSubmit={handleSubmit}>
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
  );
};

export { EntityForm };
export type { PropsOfEntityForm };
