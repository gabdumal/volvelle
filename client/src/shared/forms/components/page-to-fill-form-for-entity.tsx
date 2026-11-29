import type { PropsWithChildren, ReactNode, SubmitEvent } from "react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { ButtonsContainer } from "@/shared/components/layout/buttons-container";
import { Page, type PropsOfPage } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";
import { Field, FieldGroup } from "@/shared/components/ui/field";
import { toast } from "@/shared/components/ui/toast";
import { useFormContext } from "@/shared/forms/form-context";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfPageToFillFormForEntity extends PropsWithChildren {
  breadcrumbs?: ReactNode;
  mode: "create" | "edit";
  namesOfEntity: NamesOfEntity;
  subtitle: string;
  width?: PropsOfPage["width"];
}

const PageToFillFormForEntity = ({
  breadcrumbs,
  children,
  mode,
  namesOfEntity,
  subtitle,
  width,
}: PropsOfPageToFillFormForEntity) => {
  const form = useFormContext();
  const action = mode === "create" ? "Create" : "Edit";
  const title = `${action} ${namesOfEntity.singular}`;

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
    <Page breadcrumbs={breadcrumbs} subtitle={subtitle} title={title} width={width}>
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

export { PageToFillFormForEntity };
export type { PropsOfPageToFillFormForEntity };
