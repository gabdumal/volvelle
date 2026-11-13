import type { UseFormReturn } from "react-hook-form";

import type { ProjectFormValues } from "@/features/projects/schemas/project-form.schema";

import { ProjectApiError } from "@/features/projects/api/projects";
import { definitionsOfProject } from "@/features/projects/lib/definitions";

const nameFieldName = definitionsOfProject.entity.fields.name.name;
const descriptionFieldName =
  definitionsOfProject.entity.fields.description.name;

const setProjectFormApiError = (
  form: UseFormReturn<ProjectFormValues>,
  error: unknown,
): boolean => {
  if (!(error instanceof ProjectApiError)) {
    return false;
  }

  if (error.field === nameFieldName || error.field === descriptionFieldName) {
    form.setError(error.field, {
      message: error.message,
      type: "server",
    });

    return true;
  }

  return false;
};

export { setProjectFormApiError };
