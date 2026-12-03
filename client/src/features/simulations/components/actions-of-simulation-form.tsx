import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Button } from "@/shared/components/ui/button";

interface PropsOfActionsOfSimulationForm {
  isSubmitDisabled: boolean;
  isSubmitting?: boolean;
  onCancel: () => void;
}

const ActionsOfSimulationForm = ({
  isSubmitDisabled,
  isSubmitting = false,
  onCancel,
}: PropsOfActionsOfSimulationForm) => (
  <ContainerOfButtons className="justify-end">
    <Button disabled={isSubmitting} onClick={onCancel} type="button" variant="outline">
      Cancel
    </Button>
    <Button disabled={isSubmitDisabled || isSubmitting} type="submit">
      {isSubmitting ? "Creating…" : "Create and queue simulation"}
    </Button>
  </ContainerOfButtons>
);

export { ActionsOfSimulationForm };
