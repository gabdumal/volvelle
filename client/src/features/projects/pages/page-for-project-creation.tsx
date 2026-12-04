import { useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { useCreateMutationOfProject } from "@/features/projects/data-access/mutations-of-project";
import { FormOfProject } from "@/features/projects/forms/form-of-project";
import { DEFAULT_VALUES_OF_FORM_OF_PROJECT } from "@/features/projects/forms/schemas/schema-of-form-of-project";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";

interface PropsOfPageForProjectCreation {
  ancestors: readonly AncestorOfResource[];
}

const PageForProjectCreation = ({ ancestors }: PropsOfPageForProjectCreation) => {
  const mutation = useCreateMutationOfProject();
  const navigate = useNavigate();

  const submit = async (values: typeof DEFAULT_VALUES_OF_FORM_OF_PROJECT) =>
    await mutation.mutateAsync({ name: values.name.trim(), notes: values.notes });

  const handleSuccess = async (_project: DtoOfProject): Promise<void> => {
    await navigate({ to: "/projects" });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Create project" />}
      title="Create project"
    >
      <FormOfProject
        defaultValues={DEFAULT_VALUES_OF_FORM_OF_PROJECT}
        mode="create"
        onCancel={async () => {
          await navigate({ to: "/projects" });
        }}
        onSuccess={handleSuccess}
        submit={submit}
      />
    </Page>
  );
};

export { PageForProjectCreation };
export type { PropsOfPageForProjectCreation };
