import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";

import { toast } from "@/components/ui/toast";
import { useCreateProjectMutation } from "@/features/projects/api/project-mutations";
import { setProjectFormApiError } from "@/features/projects/lib/project-form-errors";
import { presentationOfProject } from "@/features/projects/presentation/presentation";
import {
  projectFormSchema,
  type ProjectFormValues,
} from "@/features/projects/schemas/project-form.schema";
import { capitalizeFirst } from "@/lib/capitalize";
import { navigateWithErrorToast } from "@/lib/navigate-with-error-toast";

import { ProjectFormFields } from "./project-form-fields";

const CreateProjectForm = () => {
  const createProjectMutation = useCreateProjectMutation();
  const navigate = useNavigate();
  const form = useForm<ProjectFormValues>({
    defaultValues: {
      description: "",
      name: "",
    },
    resolver: zodResolver(projectFormSchema),
  });

  const onSubmit = async (data: ProjectFormValues) => {
    const project = await createProjectMutation
      .mutateAsync(data)
      .catch((error: unknown) => {
        if (setProjectFormApiError(form, error)) {
          return null;
        }

        toast.add({
          description:
            error instanceof Error
              ? error.message
              : `An unexpected error occurred while creating the ${presentationOfProject.entity.name.singular}. Please try again.`,
          title: `Unable to create ${presentationOfProject.entity.name.singular}`,
          type: "error",
        });

        return null;
      });

    if (project === null) {
      return;
    }

    form.reset();

    toast.add({
      description: `“${project.name}” has been created successfully.`,
      title: `${capitalizeFirst(presentationOfProject.entity.name.singular)} created`,
      type: "success",
    });

    navigateWithErrorToast(navigate, `/${presentationOfProject.routeName}`, {
      description: `“${project.name}” was created, but navigation failed. Please return to the ${presentationOfProject.entity.name.plural} list.`,
    });
  };

  return (
    <ProjectFormFields
      form={form}
      onCancel={() => {
        navigateWithErrorToast(
          navigate,
          `/${presentationOfProject.routeName}`,
          {
            description: `Unable to return to the ${presentationOfProject.entity.name.plural} list. Please try navigating again.`,
          },
        );
      }}
      onSubmit={onSubmit}
      submitLabel="Create"
      submittingLabel="Creating..."
    />
  );
};

export { CreateProjectForm };
