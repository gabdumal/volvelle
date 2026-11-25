import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { mutationsOfProject } from "@/features/projects/api/project.mutations";
import { keysOfProject, queriesOfProject } from "@/features/projects/api/project.queries";
import { FormOfProject } from "@/features/projects/forms/form-of-project";
import { DEFAULT_VALUES_OF_FORM_OF_PROJECT } from "@/features/projects/forms/form-of-project.schema";

const PageForProjectCreation = () => {
  const mutation = useMutation(mutationsOfProject.create());
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const submit = async (values: typeof DEFAULT_VALUES_OF_FORM_OF_PROJECT) =>
    await mutation.mutateAsync({ name: values.name.trim(), notes: values.notes });

  const handleSuccess = async (project: DtoOfProject) => {
    queryClient.setQueryData(queriesOfProject.detail(project.id).queryKey, project);
    await queryClient.invalidateQueries({ queryKey: keysOfProject.list() });
    await navigate({ to: "/projects" });
  };

  return (
    <FormOfProject
      defaultValues={DEFAULT_VALUES_OF_FORM_OF_PROJECT}
      mode="create"
      onSuccess={handleSuccess}
      submit={submit}
      subtitle="Start a new workspace for your game design and development ideas."
    />
  );
};

export { PageForProjectCreation };
