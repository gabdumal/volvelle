import { toast } from "@/shared/components/ui/toast";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfErrorMessageForEntityLoading {
  error: unknown;
  nameOfEntity: string;
}

const addErrorToastForEntityLoading = ({
  error,
  nameOfEntity,
}: PropsOfErrorMessageForEntityLoading): void => {
  toast.add({
    description: getMessageOfError(
      error,
      `Check the application status and try loading ${nameOfEntity} again.`,
    ),
    title: `Could not reload ${nameOfEntity}`,
    type: "error",
  });
};

export { addErrorToastForEntityLoading };
