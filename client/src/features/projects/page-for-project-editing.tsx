import { useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { useUpdateMutationOfProject } from "@/features/projects/api/mutations-of-project";
import { FormOfProject } from "@/features/projects/forms/form-of-project";
import { getValuesOfFormOfProject } from "@/features/projects/forms/schema-of-form-of-project";
import { BreadcrumbsOfProject } from "@/features/projects/navigation/breadcrumbs-of-project";

interface PropsOfPageForProjectEditing {
  project: DtoOfProject;
}

const PageForProjectEditing = ({ project }: PropsOfPageForProjectEditing) => {
  const mutation = useUpdateMutationOfProject();
  const navigate = useNavigate();

  const submit = async (values: ReturnType<typeof getValuesOfFormOfProject>) =>
    await mutation.mutateAsync({ id: project.id, name: values.name.trim(), notes: values.notes });

  const handleSuccess = async (updatedProject: DtoOfProject): Promise<void> => {
    await navigate({ params: { idOfProject: updatedProject.id }, to: "/projects/$idOfProject" });
  };

  return (
    <FormOfProject
      breadcrumbs={<BreadcrumbsOfProject current="Edit project" project={project} />}
      defaultValues={getValuesOfFormOfProject(project)}
      key={project.id}
      mode="edit"
      onCancel={async () => {
        await navigate({
          params: { idOfProject: project.id },
          to: "/projects/$idOfProject",
        });
      }}
      onSuccess={handleSuccess}
      submit={submit}
      subtitle="Update this project's details."
    />
  );
};

export { PageForProjectEditing };
export type { PropsOfPageForProjectEditing };
