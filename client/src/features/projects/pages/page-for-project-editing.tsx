import { useNavigate } from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { useUpdateMutationOfProject } from "@/features/projects/data-access/mutations-of-project";
import { FormOfProject } from "@/features/projects/forms/form-of-project";
import { getValuesOfFormOfProject } from "@/features/projects/forms/schemas/schema-of-form-of-project";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";

interface PropsOfPageForProjectEditing {
  ancestors: readonly AncestorOfResource[];
  project: DtoOfProject;
}

const PageForProjectEditing = ({ ancestors, project }: PropsOfPageForProjectEditing) => {
  const mutation = useUpdateMutationOfProject();
  const navigate = useNavigate();

  const submit = async (values: ReturnType<typeof getValuesOfFormOfProject>) =>
    await mutation.mutateAsync({ id: project.id, name: values.name.trim(), notes: values.notes });

  const handleSuccess = async (updatedProject: DtoOfProject): Promise<void> => {
    await navigate({ params: { idOfProject: updatedProject.id }, to: "/projects/$idOfProject" });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Edit project" />}
      title="Edit project"
    >
      <FormOfProject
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
      />
    </Page>
  );
};

export { PageForProjectEditing };
export type { PropsOfPageForProjectEditing };
