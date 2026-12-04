import { toast } from "@/shared/components/ui/toast";

interface PropsOfNotification {
  description: string;
  title: string;
}

const addSuccessNotification = ({ description, title }: PropsOfNotification): void => {
  toast.add({ description, title, type: "success" });
};

const addWarningNotification = ({ description, title }: PropsOfNotification): void => {
  toast.add({ description, title, type: "warning" });
};

const addErrorNotification = ({ description, title }: PropsOfNotification): void => {
  toast.add({ description, title, type: "error" });
};

export { addErrorNotification, addSuccessNotification, addWarningNotification };
export type { PropsOfNotification };
