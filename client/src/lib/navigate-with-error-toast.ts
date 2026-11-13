import type { useNavigate } from "react-router";

import { toast } from "@/components/ui/toast";

type NavigateFunction = ReturnType<typeof useNavigate>;

interface PropsOfNavigateWithErrorToast {
  description: string;
  title?: string;
}

/**
 * Navigate and report failures consistently without exposing
 * an unhandled Promise to event handlers or mutation callbacks.
 */
const navigateWithErrorToast = (
  navigate: NavigateFunction,
  target: string,
  { description, title = "Navigation failed" }: PropsOfNavigateWithErrorToast,
): void => {
  const showErrorToast = (): void => {
    toast.add({
      description,
      title,
      type: "error",
    });
  };

  try {
    const navigationResult = navigate(target);

    if (navigationResult instanceof Promise) {
      navigationResult.catch(showErrorToast);
    }
  } catch {
    showErrorToast();
  }
};

export { navigateWithErrorToast };
