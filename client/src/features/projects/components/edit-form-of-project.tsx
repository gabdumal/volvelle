import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router";

import type { DtoOfProject } from "@/shared/api/tauri";

import { navigateWithErrorToast } from "@/lib/navigate-with-error-toast";
import { NameAndDescriptionFields } from "@/shared/forms/components/name-and-description-fields";

import { useUpdateMutationOfProject } from "../api/mutations-of-project";
import { rulesOfProject } from "../domain/rules-of-project";
import {
  notifyMutationSuccessOfProject,
  submitFormMutationOfProject,
} from "../lib/form-submission-of-project";
import {
  pathsOfProject,
  presentationOfProject,
} from "../presentation/presentation-of-project";
import {
  formSchemaOfProject,
  type FormValuesOfProject,
} from "../schemas/form-schema-of-project";

interface PropsOfEditFormOfProject {
  project: DtoOfProject;
}

const EditFormOfProject = ({ project }: PropsOfEditFormOfProject) => {
  const updateProjectMutation = useUpdateMutationOfProject();
  const navigate = useNavigate();
  const form = useForm<FormValuesOfProject>({
    defaultValues: {
      description: project.description,
      name: project.name,
    },
    resolver: zodResolver(formSchemaOfProject),
  });

  const onSubmit = async (data: FormValuesOfProject) => {
    const updatedProject = await submitFormMutationOfProject(
      form,
      () => updateProjectMutation.mutateAsync({ id: project.id, ...data }),
      "update",
    );

    if (updatedProject === null) {
      return;
    }

    form.reset({
      description: updatedProject.description,
      name: updatedProject.name,
    });

    notifyMutationSuccessOfProject(updatedProject, "update");

    navigateWithErrorToast(navigate, pathsOfProject.detail(updatedProject.id), {
      description:
        `The “${updatedProject.name}” of ${presentationOfProject.entity.name.singular} was updated, but navigation failed. Please return to the ` +
        `${presentationOfProject.entity.name.singular} details page.`,
    });
  };

  return (
    <NameAndDescriptionFields
      form={form}
      isSubmitDisabled={!form.formState.isDirty}
      onCancel={() => {
        navigateWithErrorToast(navigate, pathsOfProject.detail(project.id), {
          description:
            `Unable to return to the ${presentationOfProject.entity.name.singular} details page. ` +
            "Please try navigating again.",
        });
      }}
      onSubmit={onSubmit}
      rules={rulesOfProject}
      submitLabel="Save changes"
      submittingLabel="Saving..."
    />
  );
};

export { EditFormOfProject };
