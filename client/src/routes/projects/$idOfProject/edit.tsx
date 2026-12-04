import { useSuspenseQuery } from "@tanstack/react-query";
import { type ErrorComponentProps, createFileRoute } from "@tanstack/react-router";

import { createAncestorsOfProject } from "@/app/composition/ancestors-of-resource-hierarchy";
import { queriesOfProject } from "@/features/projects/api/queries-of-project";
import { DEFINITION_OF_PROJECT } from "@/features/projects/definition-of-project";
import { PageForProjectEditing } from "@/features/projects/pages/page-for-project-editing";
import { Route as RouteOfProject } from "@/routes/projects/$idOfProject/route";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { loaderForStateOfDevelopmentRoute } from "@/shared/router/state-of-development-route";

const ComponentForRouteToEditProject = () => {
  const { idOfProject } = RouteOfProject.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  return <PageForProjectEditing ancestors={createAncestorsOfProject(project)} project={project} />;
};

// Keep retry local to the route whose loader failed.
const ComponentForErrorOnRouteToEditProject = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = RouteOfProject.useParams();

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_PROJECT}
      error={error}
      idOfRoute="/projects/$idOfProject/edit"
      nameOfEntity={DEFINITION_OF_PROJECT.names.singular}
      optionsOfQuery={queriesOfProject.detail(idOfProject)}
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/edit")({
  component: ComponentForRouteToEditProject,
  errorComponent: ComponentForErrorOnRouteToEditProject,
  loader: loaderForStateOfDevelopmentRoute("/projects/$idOfProject/edit"),
});

export { Route };
