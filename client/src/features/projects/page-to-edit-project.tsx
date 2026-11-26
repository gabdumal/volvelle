import { useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { useUpdateMutationOfProject } from "@/features/projects/api/project.mutations";
import { FormOfProject } from "@/features/projects/forms/form-of-project";
import { getValuesOfFormOfProject } from "@/features/projects/forms/form-of-project.schema";
import { BreadcrumbsOfProject } from "@/features/projects/navigation/breadcrumbs-of-project";

interface PropsOfPageToEditProject {
  project: DtoOfProject;
}

const PageToEditProject = ({ project }: PropsOfPageToEditProject) => {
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
      onSuccess={handleSuccess}
      submit={submit}
      subtitle="Update this project's details."
    />
  );
};

export { PageToEditProject };
export type { PropsOfPageToEditProject };
