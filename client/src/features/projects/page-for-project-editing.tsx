import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { mutationsOfProject } from "@/features/projects/api/project.mutations";
import { keysOfProject, queriesOfProject } from "@/features/projects/api/project.queries";
import { FormOfProject } from "@/features/projects/forms/form-of-project";
import { getValuesOfFormOfProject } from "@/features/projects/forms/form-of-project.schema";

interface PropsOfPageForProjectEditing {
  project: DtoOfProject;
}

const PageForProjectEditing = ({ project }: PropsOfPageForProjectEditing) => {
  const mutation = useMutation(mutationsOfProject.update());
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const submit = async (values: ReturnType<typeof getValuesOfFormOfProject>) =>
    await mutation.mutateAsync({ id: project.id, name: values.name.trim(), notes: values.notes });

  const handleSuccess = async (updatedProject: DtoOfProject) => {
    queryClient.setQueryData(queriesOfProject.detail(updatedProject.id).queryKey, updatedProject);
    await queryClient.invalidateQueries({ queryKey: keysOfProject.list() });
    await navigate({ params: { idOfProject: updatedProject.id }, to: "/projects/$idOfProject" });
  };

  return (
    <FormOfProject
      defaultValues={getValuesOfFormOfProject(project)}
      key={project.id}
      mode="edit"
      onSuccess={handleSuccess}
      submit={submit}
      subtitle="Update this project's name and notes."
    />
  );
};

export { PageForProjectEditing };
