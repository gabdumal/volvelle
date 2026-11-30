import { useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { useCreateMutationOfProject } from "@/features/projects/api/mutations-of-project";
import { FormOfProject } from "@/features/projects/forms/form-of-project";
import { DEFAULT_VALUES_OF_FORM_OF_PROJECT } from "@/features/projects/forms/schema-of-form-of-project";
import { BreadcrumbsOfProject } from "@/features/projects/navigation/breadcrumbs-of-project";

const PageForProjectCreation = () => {
  const mutation = useCreateMutationOfProject();
  const navigate = useNavigate();

  const submit = async (values: typeof DEFAULT_VALUES_OF_FORM_OF_PROJECT) =>
    await mutation.mutateAsync({ name: values.name.trim(), notes: values.notes });

  const handleSuccess = async (_project: DtoOfProject): Promise<void> => {
    await navigate({ to: "/projects" });
  };

  return (
    <FormOfProject
      breadcrumbs={<BreadcrumbsOfProject current="Create project" />}
      defaultValues={DEFAULT_VALUES_OF_FORM_OF_PROJECT}
      mode="create"
      onCancel={async () => {
        await navigate({ to: "/projects" });
      }}
      onSuccess={handleSuccess}
      submit={submit}
      subtitle="Start a new workspace for your game design and development ideas."
    />
  );
};

export { PageForProjectCreation };
