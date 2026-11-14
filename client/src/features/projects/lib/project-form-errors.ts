import type { UseFormReturn } from "react-hook-form";

import type { ProjectFormValues } from "@/features/projects/schemas/project-form.schema";

import { ProjectApiError } from "@/features/projects/api/projects";

const setProjectFormApiError = (
  form: UseFormReturn<ProjectFormValues>,
  error: unknown,
): boolean => {
  if (!(error instanceof ProjectApiError)) {
    return false;
  }

  if (error.field) {
    form.setError(error.field, {
      message: error.message,
      type: "server",
    });

    return true;
  }

  return false;
};

export { setProjectFormApiError };
