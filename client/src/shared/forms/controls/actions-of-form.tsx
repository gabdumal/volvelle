import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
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
  <ContainerOfPills className="justify-end">
    <Button disabled={isSubmitting} onClick={onCancel} type="button" variant="outline">
      Cancel
    </Button>

    <ButtonForFormSubmission
      disabled={isSubmitDisabled}
      isSubmitting={isSubmitting}
      label={label}
      labelWhileSubmitting={labelWhileSubmitting}
    />
  </ContainerOfPills>
);

export { ActionsOfForm };
export type { PropsOfActionsOfForm };
