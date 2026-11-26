import { toast } from "@/shared/components/ui/toast";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfEntityLoadingErrorMessage {
  error: unknown;
  nameOfEntity: string;
}

const addErrorToastOfEntityLoading = ({
  error,
  nameOfEntity,
}: PropsOfEntityLoadingErrorMessage): void => {
  toast.add({
    description: getMessageOfError(
      error,
      `Check the application status and try loading ${nameOfEntity} again.`,
    ),
    title: `Could not reload ${nameOfEntity}`,
    type: "error",
  });
};

export { addErrorToastOfEntityLoading };
