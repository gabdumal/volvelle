import { type PropsWithChildren, type SubmitEvent, useState } from "react";

import type { ModeOfFormForEntity } from "@/shared/forms/notifications-of-form-for-entity";
import type { NamesOfEntity } from "@/shared/lib/entity";

import { ErrorAlert } from "@/shared/components/feedback/error-alert";
import { Field, FieldGroup } from "@/shared/components/ui/field";
import { ActionsOfForm } from "@/shared/forms/controls/actions-of-form";
import { StatusOfFormSubmission } from "@/shared/forms/controls/status-of-form-submission";
import { handleSubmitOfForm } from "@/shared/forms/handle-submit-of-form";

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
  const [errorOfForm, setErrorOfForm] = useState<{
    description: string;
    error: unknown;
    title: string;
  } | null>(null);

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    setErrorOfForm(null);
    handleSubmitOfForm({ event, submit: onSubmit }).catch((error: unknown) => {
      setErrorOfForm({
        description: "The form could not be submitted. Review the error details and try again.",
        error,
        title: `${mode === "create" ? "Creation" : "Saving"} failed`,
      });
    });
  };

  const handleCancel = (): void => {
    setErrorOfForm(null);
    onCancel().catch((error: unknown) => {
      setErrorOfForm({
        description: "The page could not be closed. Review the error details and try again.",
        error,
        title: "Navigation failed",
      });
    });
  };

  return (
    <>
      {errorOfForm === null ? null : (
        <ErrorAlert
          className="mb-4"
          description={errorOfForm.description}
          error={errorOfForm.error}
          headingLevel="h2"
          title={errorOfForm.title}
        />
      )}
      <form aria-busy={isBusy || isSubmitting} className="w-full" onSubmit={handleSubmit}>
        <FieldGroup>
          {children}
          <Field className="grid grid-flow-col" orientation="horizontal">
            <ActionsOfForm
              isSubmitDisabled={isSubmitDisabled}
              isSubmitting={isSubmitting}
              label={label}
              labelWhileSubmitting={labelWhileSubmittingResolved}
              onCancel={handleCancel}
            />
          </Field>
        </FieldGroup>
      </form>
      <StatusOfFormSubmission isSubmitting={isSubmitting} message={messageOfSubmission} />
    </>
  );
};

export { FormForEntityLayout };
export type { PropsOfFormForEntityLayout };
