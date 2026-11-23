import type { UseFormReturn } from "react-hook-form";

import type { DtoOfProject } from "@/shared/api/tauri";

import { toast } from "@/components/ui/toast";
import { capitalizeFirst } from "@/lib/capitalize";
import { formatErrorMessage } from "@/lib/format-error-message";

import type { FormValuesOfProject } from "../schemas/form-schema-of-project";

import { ApiErrorOfProject } from "../api/api-of-project";
import { presentationOfProject } from "../presentation/presentation-of-project";

const mutationMessagesOfProject = {
  create: { gerund: "creating", pastTense: "created" },
  update: { gerund: "updating", pastTense: "updated" },
} as const;

type ActionOfMutationOfProject = keyof typeof mutationMessagesOfProject;

const notifyMutationSuccessOfProject = (
  project: DtoOfProject,
  action: ActionOfMutationOfProject,
) => {
  const entityName = presentationOfProject.entity.name.singular;
  const { pastTense } = mutationMessagesOfProject[action];

  toast.add({
    description: `“${project.name}” has been ${pastTense} successfully.`,
    title: `${capitalizeFirst(entityName)} ${pastTense}`,
    type: "success",
  });
};

const submitFormMutationOfProject = async <MutationResult>(
  form: UseFormReturn<FormValuesOfProject>,
  mutation: () => Promise<MutationResult>,
  action: ActionOfMutationOfProject,
): Promise<null | MutationResult> => {
  try {
    return await mutation();
  } catch (error: unknown) {
    if (error instanceof ApiErrorOfProject && error.field) {
      form.setError(error.field, {
        message: error.message,
        type: "server",
      });

      return null;
    }

    const entityName = presentationOfProject.entity.name.singular;
    const { gerund } = mutationMessagesOfProject[action];

    toast.add({
      description: formatErrorMessage(
        error,
        `An unexpected error occurred while ${gerund} the ${entityName}. Please try again.`,
      ),
      title: `Unable to ${action} the ${entityName}`,
      type: "error",
    });

    return null;
  }
};

export { notifyMutationSuccessOfProject, submitFormMutationOfProject };
