import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";

import type { ProjectDto } from "@/shared/api/tauri";

import { toast } from "@/components/ui/toast";
import { useUpdateProjectMutation } from "@/features/projects/api/project-mutations";
import { setProjectFormApiError } from "@/features/projects/lib/project-form-errors";
import { presentationOfProject } from "@/features/projects/presentation/presentation";
import {
  projectFormSchema,
  type ProjectFormValues,
} from "@/features/projects/schemas/project-form.schema";
import { capitalizeFirst } from "@/lib/capitalize";
import { navigateWithErrorToast } from "@/lib/navigate-with-error-toast";

import { ProjectFormFields } from "./project-form-fields";

interface PropsOfEditProjectForm {
  project: ProjectDto;
}

const EditProjectForm = ({ project }: PropsOfEditProjectForm) => {
  const updateProjectMutation = useUpdateProjectMutation();
  const navigate = useNavigate();
  const form = useForm<ProjectFormValues>({
    defaultValues: {
      description: project.description,
      name: project.name,
    },
    resolver: zodResolver(projectFormSchema),
  });

  const onSubmit = async (data: ProjectFormValues) => {
    const updatedProject = await updateProjectMutation
      .mutateAsync({ id: project.id, ...data })
      .catch((error: unknown) => {
        if (setProjectFormApiError(form, error)) {
          return null;
        }

        toast.add({
          description:
            error instanceof Error
              ? error.message
              : `An unexpected error occurred while updating the ${presentationOfProject.entity.name.singular}. Please try again.`,
          title: `Unable to update ${presentationOfProject.entity.name.singular}`,
          type: "error",
        });

        return null;
      });

    if (updatedProject === null) {
      return;
    }

    form.reset({
      description: updatedProject.description,
      name: updatedProject.name,
    });

    toast.add({
      description: `“${updatedProject.name}” has been updated successfully.`,
      title: `${capitalizeFirst(presentationOfProject.entity.name.singular)} updated`,
      type: "success",
    });

    navigateWithErrorToast(
      navigate,
      `/${presentationOfProject.routeName}/${updatedProject.id}`,
      {
        description: `“${updatedProject.name}” was updated, but navigation failed. Please return to the ${presentationOfProject.entity.name.singular} details page.`,
      },
    );
  };

  return (
    <ProjectFormFields
      form={form}
      isSubmitDisabled={!form.formState.isDirty}
      onCancel={() => {
        navigateWithErrorToast(
          navigate,
          `/${presentationOfProject.routeName}/${project.id}`,
          {
            description: `Unable to return to the ${presentationOfProject.entity.name.singular} details page. Please try navigating again.`,
          },
        );
      }}
      onSubmit={onSubmit}
      submitLabel="Save changes"
      submittingLabel="Saving..."
    />
  );
};

export { EditProjectForm };
