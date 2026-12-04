import type { PropsWithChildren, SubmitEvent } from "react";

import type { ModeOfFormForEntity } from "@/shared/forms/messages-of-form-for-entity";
import type { NamesOfEntity } from "@/shared/lib/entity";

import { Field, FieldGroup } from "@/shared/components/ui/field";
import { toast } from "@/shared/components/ui/toast";
import { ActionsOfForm } from "@/shared/forms/components/actions-of-form";
import { FormSubmissionStatus } from "@/shared/forms/components/form-submission-status";
import { handleSubmitOfForm } from "@/shared/forms/handle-submit-of-form";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfFormForEntityLayout extends PropsWithChildren {
  isBusy?: boolean;
  isSubmitDisabled?: boolean;
  isSubmitting: boolean;
  labelOfSubmit?: string;
  labelWhileSubmitting?: string;
  mode: ModeOfFormForEntity;
  namesOfEntity: NamesOfEntity;
  onCancel: () => Promise<unknown>;
  onSubmit: () => Promise<unknown>;
}

const FormForEntityLayout = ({
  children,
  isBusy = false,
  isSubmitDisabled = false,
  isSubmitting,
  labelOfSubmit,
  labelWhileSubmitting,
  mode,
  namesOfEntity,
  onCancel,
  onSubmit,
}: PropsOfFormForEntityLayout) => {
  const label = labelOfSubmit ?? (mode === "create" ? "Create" : "Save");
  const labelWhileSubmittingResolved =
    labelWhileSubmitting ?? (mode === "create" ? "Creating..." : "Saving...");
  const actionOfSubmission = mode === "create" ? "Creating" : "Saving";
  const messageOfSubmission = `${actionOfSubmission} ${namesOfEntity.singular}…`;

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    handleSubmitOfForm({ event, submit: onSubmit }).catch((error: unknown) => {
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
    <>
      <form aria-busy={isBusy || isSubmitting} className="w-full" onSubmit={handleSubmit}>
        <FieldGroup>
          {children}
          <Field className="grid grid-flow-col" orientation="horizontal">
            <ActionsOfForm
              isSubmitDisabled={isSubmitDisabled}
              isSubmitting={isSubmitting}
              label={label}
              labelWhileSubmitting={labelWhileSubmittingResolved}
              onCancel={onCancel}
            />
          </Field>
        </FieldGroup>
      </form>
      <FormSubmissionStatus isSubmitting={isSubmitting} message={messageOfSubmission} />
    </>
  );
};

export { FormForEntityLayout };
export type { PropsOfFormForEntityLayout };
