import { IconSendOff } from "@tabler/icons-react";
import { type PropsWithChildren, type SubmitEvent, useState } from "react";

import type { ModeOfFormOfEntity } from "@/shared/forms/notifications-of-form-of-entity";
import type { NamesOfEntity } from "@/shared/lib/entity";

import { Feedback } from "@/shared/components/feedback/feedback";
import { Field, FieldGroup } from "@/shared/components/ui/field";
import { ActionsOfForm } from "@/shared/forms/controls/actions-of-form";
import { StatusOfFormSubmission } from "@/shared/forms/controls/status-of-form-submission";
import { handleSubmitOfForm } from "@/shared/forms/handle-submit-of-form";

interface PropsOfLayoutOfFormOfEntity extends PropsWithChildren {
  isBusy?: boolean;
  isSubmitDisabled?: boolean;
  isSubmitting: boolean;
  labelOfSubmit?: string;
  labelWhileSubmitting?: string;
  mode: ModeOfFormOfEntity;
  namesOfEntity: NamesOfEntity;
  onCancel: () => Promise<unknown>;
  onSubmit: () => Promise<unknown>;
}

const LayoutOfFormOfEntity = ({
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
}: PropsOfLayoutOfFormOfEntity) => {
  const label = labelOfSubmit ?? (mode === "create" ? "Create" : "Save");
  const labelWhileSubmittingResolved =
    labelWhileSubmitting ?? (mode === "create" ? "Creating…" : "Saving…");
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
        <div>
          <Feedback
            assertive
            border="simple"
            description={errorOfForm.description}
            error={errorOfForm.error}
            headingLevel="h2"
            icon={<IconSendOff aria-hidden="true" />}
            title={errorOfForm.title}
            tone="destructive"
          />
        </div>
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

export { LayoutOfFormOfEntity };
export type { PropsOfLayoutOfFormOfEntity };
