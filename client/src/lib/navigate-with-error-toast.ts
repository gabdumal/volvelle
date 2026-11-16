import type { NavigateFunction, To } from "react-router";

import { toast } from "@/components/ui/toast";
import { formatErrorMessage } from "@/lib/format-error-message";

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
  target: number | To,
  { description, title }: PropsOfNavigateWithErrorToast,
): void => {
  const showErrorToast = (): void => {
    toast.add({
      description: formatErrorMessage(description, "Navigation failed."),
      title: formatErrorMessage(title, "Navigation failed"),
      type: "error",
    });
  };

  try {
    const navigationResult =
      typeof target === "number" ? navigate(target) : navigate(target);

    Promise.resolve(navigationResult).catch(showErrorToast);
  } catch {
    showErrorToast();
  }
};

export { navigateWithErrorToast };
