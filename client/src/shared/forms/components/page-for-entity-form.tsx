import type { PropsWithChildren, ReactNode, SubmitEvent } from "react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Page, type PropsOfPage } from "@/shared/components/layout/page";
import { Button } from "@/shared/components/ui/button";
import { Field, FieldGroup } from "@/shared/components/ui/field";
import { toast } from "@/shared/components/ui/toast";
import { useContextOfForm } from "@/shared/forms/context-of-form";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfPageForEntityForm extends PropsWithChildren {
  breadcrumbs?: ReactNode;
  mode: "create" | "edit";
  namesOfEntity: NamesOfEntity;
  onCancel: () => Promise<unknown>;
  subtitle: string;
  width?: PropsOfPage["width"];
}

const PageForEntityForm = ({
  breadcrumbs,
  children,
  mode,
  namesOfEntity,
  onCancel,
  subtitle,
  width,
}: PropsOfPageForEntityForm) => {
  const form = useContextOfForm();
  const action = mode === "create" ? "Create" : "Edit";
  const title = `${action} ${namesOfEntity.singular}`;

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const formElement = event.currentTarget;

    form
      .handleSubmit()
      .then(() => {
        window.requestAnimationFrame(() => {
          formElement.querySelector<HTMLElement>('[aria-invalid="true"]:not([disabled])')?.focus();
        });
      })
      .catch((error: unknown) => {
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
            <>
              <form aria-busy={state.isSubmitting} className="w-full" onSubmit={handleSubmit}>
                <FieldGroup>
                  {children}
                  <Field className="grid grid-flow-col" orientation="horizontal">
                    <ContainerOfButtons className="justify-end">
                      <Button
                        disabled={state.isSubmitting}
                        onClick={() => {
                          onCancel().catch((error: unknown) => {
                            toast.add({
                              description: getMessageOfError(
                                error,
                                "The page could not be closed. Please try again.",
                              ),
                              title: "Navigation failed",
                              type: "error",
                            });
                          });
                        }}
                        type="button"
                        variant="outline"
                      >
                        Cancel
                      </Button>
                      <Button disabled={isDisabled} type="submit">
                        {label}
                      </Button>
                    </ContainerOfButtons>
                  </Field>
                </FieldGroup>
              </form>
              <span aria-live="polite" className="sr-only" role="status">
                {state.isSubmitting
                  ? `${mode === "create" ? "Creating" : "Saving"} ${namesOfEntity.singular}…`
                  : ""}
              </span>
            </>
          );
        }}
      </form.Subscribe>
    </Page>
  );
};

export { PageForEntityForm };
export type { PropsOfPageForEntityForm };
