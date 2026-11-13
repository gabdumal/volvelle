import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";

import type { ProjectDto } from "@/shared/api/tauri";

import { toast } from "@/components/ui/toast";
import { useUpdateProjectMutation } from "@/features/projects/api/project-mutations";
import { definitionsOfProject } from "@/features/projects/lib/definitions";
import { setProjectFormApiError } from "@/features/projects/lib/project-form-errors";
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
      [definitionsOfProject.entity.fields.description.name]:
        project.description,
      [definitionsOfProject.entity.fields.name.name]: project.name,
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
              : `An unexpected error occurred while updating the ${definitionsOfProject.entity.name.singular}. Please try again.`,
          title: `Unable to update ${definitionsOfProject.entity.name.singular}`,
          type: "error",
        });

        return null;
      });

    if (updatedProject === null) {
      return;
    }

    form.reset({
      [definitionsOfProject.entity.fields.description.name]:
        updatedProject.description,
      [definitionsOfProject.entity.fields.name.name]: updatedProject.name,
    });

    toast.add({
      description: `“${updatedProject.name}” has been updated successfully.`,
      title: `${capitalizeFirst(definitionsOfProject.entity.name.singular)} updated`,
      type: "success",
    });

    await navigateWithErrorToast(
      navigate,
      `/${definitionsOfProject.routeName}/${updatedProject.id}`,
      {
        description: `“${updatedProject.name}” was updated, but navigation failed. Please return to the ${definitionsOfProject.entity.name.singular} details page.`,
      },
    );
  };

  return (
    <ProjectFormFields
      form={form}
      isSubmitDisabled={!form.formState.isDirty}
      onCancel={() =>
        navigateWithErrorToast(
          navigate,
          `/${definitionsOfProject.routeName}/${project.id}`,
          {
            description: `Unable to return to the ${definitionsOfProject.entity.name.singular} details page. Please try navigating again.`,
          },
        )
      }
      onSubmit={onSubmit}
      submitLabel="Save changes"
      submittingLabel="Saving..."
    />
  );
};

export { EditProjectForm };
