import { createFileRoute, useNavigate } from "@tanstack/react-router";

import type { ResponseOfProjectDetails } from "@/shared/api/generated/projects/commands";

import { useCreateMutationOfProject } from "@/features/projects/data-access/mutations-of-project";
import { DEFAULT_VALUES_OF_FORM_OF_PROJECT } from "@/features/projects/forms/schemas/schema-of-form-of-project";
import { createAncestorsOfProject } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { FormOfProject } from "@/routes/projects/-shared/form-of-project";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

interface PropsOfPageForProjectCreation {
  ancestors: readonly AncestorOfResource[];
}

const PageForProjectCreation = ({ ancestors }: PropsOfPageForProjectCreation) => {
  const mutation = useCreateMutationOfProject();
  const navigate = useNavigate({ from: "/projects/create" });

  const submit = async (values: typeof DEFAULT_VALUES_OF_FORM_OF_PROJECT) =>
    await mutation.mutateAsync({ name: values.name.trim(), notes: values.notes });

  const handleSuccess = async (project: ResponseOfProjectDetails): Promise<void> => {
    await navigate({
      params: { idOfProject: project.id },
      to: "/projects/$idOfProject",
    });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Create project" />}
      title="Create project"
      width="limited"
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

const RouteViewForProjectCreation = () => (
  <PageForProjectCreation ancestors={createAncestorsOfProject()} />
);

const Route = createFileRoute("/projects/create")({
  component: RouteViewForProjectCreation,
  loader: loaderForStateOfDevelopmentRoute("/projects/create"),
});

export { Route };
