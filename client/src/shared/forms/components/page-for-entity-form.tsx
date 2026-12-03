import type { PropsWithChildren, ReactNode, SubmitEvent } from "react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { Page, type PropsOfPage } from "@/shared/components/layout/page";
import { Field, FieldGroup } from "@/shared/components/ui/field";
import { toast } from "@/shared/components/ui/toast";
import { ActionsOfForm } from "@/shared/forms/components/actions-of-form";
import { FormSubmissionStatus } from "@/shared/forms/components/form-submission-status";
import { useContextOfForm } from "@/shared/forms/context-of-form";
import { handleSubmitOfForm } from "@/shared/forms/handle-submit-of-form";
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
    handleSubmitOfForm({
      event,
      submit: async () => {
        await form.handleSubmit();
      },
    }).catch((error: unknown) => {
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
          const label = mode === "create" ? "Create" : "Save";
          const labelWhileSubmitting = mode === "create" ? "Creating..." : "Saving...";
          const isDisabled = mode === "edit" && !state.isDirty;

          return (
            <>
              <form aria-busy={state.isSubmitting} className="w-full" onSubmit={handleSubmit}>
                <FieldGroup>
                  {children}
                  <Field className="grid grid-flow-col" orientation="horizontal">
                    <ActionsOfForm
                      isSubmitDisabled={isDisabled}
                      isSubmitting={state.isSubmitting}
                      label={label}
                      labelWhileSubmitting={labelWhileSubmitting}
                      onCancel={onCancel}
                    />
                  </Field>
                </FieldGroup>
              </form>
              <FormSubmissionStatus
                isSubmitting={state.isSubmitting}
                message={`${mode === "create" ? "Creating" : "Saving"} ${namesOfEntity.singular}…`}
              />
            </>
          );
        }}
      </form.Subscribe>
    </Page>
  );
};

export { PageForEntityForm };
export type { PropsOfPageForEntityForm };
