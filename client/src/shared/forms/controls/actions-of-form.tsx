import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Button } from "@/shared/components/ui/button";
import { ButtonForFormSubmission } from "@/shared/forms/controls/button-for-form-submission";

interface PropsOfActionsOfForm {
  isSubmitDisabled?: boolean;
  isSubmitting: boolean;
  label: string;
  labelWhileSubmitting: string;
  onCancel: () => void;
}

const ActionsOfForm = ({
  isSubmitDisabled = false,
  isSubmitting,
  label,
  labelWhileSubmitting,
  onCancel,
}: PropsOfActionsOfForm) => (
  <ContainerOfButtons className="justify-end">
    <Button disabled={isSubmitting} onClick={onCancel} type="button" variant="outline">
      Cancel
    </Button>
    <ButtonForFormSubmission
      disabled={isSubmitDisabled}
      isSubmitting={isSubmitting}
      label={label}
      labelWhileSubmitting={labelWhileSubmitting}
    />
  </ContainerOfButtons>
);

export { ActionsOfForm };
export type { PropsOfActionsOfForm };
