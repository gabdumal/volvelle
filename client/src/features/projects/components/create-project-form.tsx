import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";

import { toast } from "@/components/ui/toast";
import { useCreateProjectMutation } from "@/features/projects/api/project-mutations";
import { definitionsOfProject } from "@/features/projects/lib/definitions";
import { setProjectFormApiError } from "@/features/projects/lib/project-form-errors";
import {
  projectFormSchema,
  type ProjectFormValues,
} from "@/features/projects/schemas/project-form.schema";
import { capitalizeFirst } from "@/lib/capitalize";

import { ProjectFormFields } from "./project-form-fields";

const CreateProjectForm = () => {
  const createProjectMutation = useCreateProjectMutation();
  const navigate = useNavigate();
  const form = useForm<ProjectFormValues>({
    defaultValues: {
      [definitionsOfProject.entity.fields.description.name]: "",
      [definitionsOfProject.entity.fields.name.name]: "",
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
              : `An unexpected error occurred while creating the ${definitionsOfProject.entity.name.singular}. Please try again.`,
          title: `Unable to create ${definitionsOfProject.entity.name.singular}`,
          type: "error",
        });

        return null;
      });

    if (project === null) {
      return;
    }

    toast.add({
      description: `“${project.name}” has been created successfully.`,
      title: `${capitalizeFirst(definitionsOfProject.entity.name.singular)} created`,
      type: "success",
    });

    await navigate(`/${definitionsOfProject.routeName}`);
  };

  return (
    <ProjectFormFields
      form={form}
      onCancel={() => {
        void navigate(`/${definitionsOfProject.routeName}`);
      }}
      onSubmit={onSubmit}
      submitLabel="Create"
      submittingLabel="Creating..."
    />
  );
};

export { CreateProjectForm };
