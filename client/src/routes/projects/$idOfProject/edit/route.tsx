import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  useNavigate,
} from "@tanstack/react-router";

import type { ResponseOfProjectDetails } from "@/shared/api/generated/projects/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { useUpdateMutationOfProject } from "@/features/projects/data-access/mutations-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { getValuesOfFormOfProject } from "@/features/projects/forms/schemas/schema-of-form-of-project";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { createAncestorsOfProject } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { FormOfProject } from "@/routes/projects/-shared/form-of-project";
import { DataRefreshWarning } from "@/shared/components/feedback/states/data-refresh-warning";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";
import { PageForEntityLoadError } from "@/shared/router/page-for-entity-load-error";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

interface PropsOfPageForProjectEditing {
  ancestors: readonly AncestorOfResource[];
  onRetryProject: () => Promise<void>;
  project: ResponseOfProjectDetails;
  refreshErrorOfProject: Error | null;
}

const PageForProjectEditing = ({
  ancestors,
  onRetryProject,
  project,
  refreshErrorOfProject,
}: PropsOfPageForProjectEditing) => {
  const mutation = useUpdateMutationOfProject();
  const navigate = useNavigate();

  const submit = async (values: ReturnType<typeof getValuesOfFormOfProject>) =>
    await mutation.mutateAsync({ id: project.id, name: values.name.trim(), notes: values.notes });

  const handleSuccess = async (updatedProject: ResponseOfProjectDetails): Promise<void> => {
    await navigate({ params: { idOfProject: updatedProject.id }, to: "/projects/$idOfProject" });
  };

  return (
    <Page
      breadcrumbs={<BreadcrumbsOfResource ancestors={ancestors} current="Edit project" />}
      title="Edit project"
      width="limited"
    >
      {refreshErrorOfProject === null ? null : (
        <DataRefreshWarning
          description="The latest project information could not be loaded. The previously loaded project details remain available and may be out of date."
          error={refreshErrorOfProject}
          headingLevel="h2"
          onRetry={onRetryProject}
        />
      )}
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

const RouteViewForProjectEditing = () => {
  const { idOfProject } = RouteOfProject.useParams();
  const queryOfProject = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const refreshErrorOfProject = throwIfQueryHasError(
    queryOfProject,
    DEFINITION_OF_PROJECT.isNotFoundError,
  );
  const { data: project } = queryOfProject;
  const retryProject = async (): Promise<void> => {
    await queryOfProject.refetch({ throwOnError: true });
  };

  return (
    <PageForProjectEditing
      ancestors={createAncestorsOfProject(project)}
      onRetryProject={retryProject}
      project={project}
      refreshErrorOfProject={refreshErrorOfProject}
    />
  );
};

// Keep retry local to the route whose loader failed.
const ErrorStateForProjectEditingRoute = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = RouteOfProject.useParams();

  return (
    <PageForEntityLoadError
      definitionOfEntity={DEFINITION_OF_PROJECT}
      error={error}
      idOfRoute="/projects/$idOfProject/edit"
      nameOfEntity={DEFINITION_OF_PROJECT.names.singular}
      optionsOfQuery={queriesOfProject.detail(idOfProject)}
      returnToParent={{
        nameOfParent: "project",
        renderLinkToParent: <Link params={{ idOfProject }} to="/projects/$idOfProject" />,
      }}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/edit")({
  component: RouteViewForProjectEditing,
  errorComponent: ErrorStateForProjectEditingRoute,
  loader: loaderForStateOfDevelopmentRoute("/projects/$idOfProject/edit"),
});

export { Route };
