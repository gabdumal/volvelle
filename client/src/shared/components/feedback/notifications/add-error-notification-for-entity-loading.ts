import { addErrorNotification } from "@/shared/components/feedback/notifications/add-notification";
import { getMessageOfError } from "@/shared/lib/errors";

interface PropsOfErrorNotificationForEntityLoading {
  error: unknown;
  nameOfEntity: string;
}

const addErrorNotificationForEntityLoading = ({
  error,
  nameOfEntity,
}: PropsOfErrorNotificationForEntityLoading): void => {
  addErrorNotification({
    description: getMessageOfError(
      error,
      `Check the application status and try loading ${nameOfEntity} again.`,
    ),
    title: `Could not reload ${nameOfEntity}`,
  });
};

export { addErrorNotificationForEntityLoading };
