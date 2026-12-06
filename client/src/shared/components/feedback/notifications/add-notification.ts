import { toast } from "@/shared/components/ui/toast";

interface PropsOfNotification {
  description: string;
  title: string;
}

const addSuccessNotification = ({ description, title }: PropsOfNotification): void => {
  toast.add({
    description,
    priority: "low",
    title,
    type: "success",
  });
};

const addWarningNotification = ({ description, title }: PropsOfNotification): void => {
  toast.add({
    description,
    priority: "low",
    title,
    type: "warning",
  });
};

export { addSuccessNotification, addWarningNotification };
export type { PropsOfNotification };
