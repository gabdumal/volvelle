import { useSuspenseQuery } from "@tanstack/react-query";
import {
  type ErrorComponentProps,
  Link,
  createFileRoute,
  useNavigate,
} from "@tanstack/react-router";

import type { DtoOfProject } from "@/shared/api/generated/projects/commands";

import { DEFINITION_OF_PROJECT } from "@/features/projects/data-access/definition-of-project";
import { useUpdateMutationOfProject } from "@/features/projects/data-access/mutations-of-project";
import { queriesOfProject } from "@/features/projects/data-access/queries-of-project";
import { getValuesOfFormOfProject } from "@/features/projects/forms/schemas/schema-of-form-of-project";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { createAncestorsOfProject } from "@/routes/projects/-shared/ancestors-of-resource-hierarchy";
import { FormOfProject } from "@/routes/projects/-shared/form-of-project";
import { Page } from "@/shared/components/layout/page";
import {
  type AncestorOfResource,
  BreadcrumbsOfResource,
} from "@/shared/components/resources/breadcrumbs-of-resource";
import { throwIfQueryHasError } from "@/shared/query/throw-if-query-has-error";
import { ErrorComponentOfEntity } from "@/shared/router/error-component-of-entity";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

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

const ComponentForRouteToEditProject = () => {
  const { idOfProject } = RouteOfProject.useParams();
  const queryOfProject = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  throwIfQueryHasError(queryOfProject);
  const { data: project } = queryOfProject;

  return <PageForProjectEditing ancestors={createAncestorsOfProject(project)} project={project} />;
};

// Keep retry local to the route whose loader failed.
const ComponentForErrorOnRouteToEditProject = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = RouteOfProject.useParams();

  return (
    <ErrorComponentOfEntity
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
  component: ComponentForRouteToEditProject,
  errorComponent: ComponentForErrorOnRouteToEditProject,
  loader: loaderForStateOfDevelopmentRoute("/projects/$idOfProject/edit"),
});

export { Route };
