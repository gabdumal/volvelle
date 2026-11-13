import type { NavigateFunction, To } from "react-router";

import { toast } from "@/components/ui/toast";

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
    const navigationResult =
      typeof target === "number" ? navigate(target) : navigate(target);

    Promise.resolve(navigationResult).catch(showErrorToast);
  } catch {
    showErrorToast();
  }
};

export { navigateWithErrorToast };
