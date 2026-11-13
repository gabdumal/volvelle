import type { useNavigate } from "react-router";

import { toast } from "@/components/ui/toast";

type NavigateFunction = ReturnType<typeof useNavigate>;
interface PropsOfNavigateWithErrorToast {
  description: string;
  title?: string;
}

/** Navigate and report failures consistently instead of leaving rejected
 * navigation promises unhandled by event handlers or mutation callbacks.
 */
const navigateWithErrorToast = async (
  navigate: NavigateFunction,
  target: string,
  { description, title = "Navigation failed" }: PropsOfNavigateWithErrorToast,
): Promise<void> => {
  try {
    await navigate(target);
  } catch {
    toast.add({
      description,
      title,
      type: "error",
    });
  }
};

export { navigateWithErrorToast };
