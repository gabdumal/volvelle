import { useSuspenseQuery } from "@tanstack/react-query";
import { type ErrorComponentProps, createFileRoute } from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { PageToEditProject } from "@/features/projects/page-to-edit-project";
import { DEFINITION_OF_PROJECT } from "@/features/projects/project.definition";
import { Route as ProjectRoute } from "@/routes/projects/$idOfProject/route";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { loaderForDevelopmentRouteState } from "@/shared/router/development-route-state";

const ComponentForRouteToEditProject = () => {
  const { idOfProject } = ProjectRoute.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  return <PageToEditProject project={project} />;
};

// Keep Edit errors local so retries invalidate the Edit route loader that owns the failure.
const ComponentForErrorOnRouteToEditProject = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = ProjectRoute.useParams();

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_PROJECT}
      error={error}
      nameOfEntity={DEFINITION_OF_PROJECT.names.singular}
      queryOptions={queriesOfProject.detail(idOfProject)}
      routeId="/projects/$idOfProject/edit"
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/edit")({
  component: ComponentForRouteToEditProject,
  errorComponent: ComponentForErrorOnRouteToEditProject,
  loader: loaderForDevelopmentRouteState("/projects/$idOfProject/edit"),
});

export { Route };
