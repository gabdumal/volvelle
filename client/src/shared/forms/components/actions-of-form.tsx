import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Button } from "@/shared/components/ui/button";
import { toast } from "@/shared/components/ui/toast";
import { ButtonForFormSubmit } from "@/shared/forms/components/button-for-form-submit";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfActionsOfForm {
  isSubmitDisabled?: boolean;
  isSubmitting: boolean;
  label: string;
  labelWhileSubmitting: string;
  onCancel: () => Promise<unknown>;
}

const ActionsOfForm = ({
  isSubmitDisabled = false,
  isSubmitting,
  label,
  labelWhileSubmitting,
  onCancel,
}: PropsOfActionsOfForm) => (
  <ContainerOfButtons className="justify-end">
    <Button
      disabled={isSubmitting}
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
    <ButtonForFormSubmit
      disabled={isSubmitDisabled}
      isSubmitting={isSubmitting}
      label={label}
      labelWhileSubmitting={labelWhileSubmitting}
    />
  </ContainerOfButtons>
);

export { ActionsOfForm };
export type { PropsOfActionsOfForm };
