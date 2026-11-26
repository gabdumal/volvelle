import { useSuspenseQuery } from "@tanstack/react-query";
import { type ErrorComponentProps, createFileRoute } from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { PageToDetailProject } from "@/features/projects/page-to-detail-project";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/prototype.definition";
import { Route as ProjectRoute } from "@/routes/projects/$idOfProject/route";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";

const ComponentForRouteToDetailProject = () => {
  const { idOfProject } = ProjectRoute.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));

  return <PageToDetailProject project={project} />;
};

const ComponentForErrorOnRouteToDetailProject = ({ error }: ErrorComponentProps) => {
  const { idOfProject } = ProjectRoute.useParams();

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_PROTOTYPE}
      error={error}
      nameOfEntity={DEFINITION_OF_PROTOTYPE.names.plural}
      queryOptions={queriesOfPrototype.list(idOfProject)}
      routeId="/projects/$idOfProject/"
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/")({
  component: ComponentForRouteToDetailProject,
  errorComponent: ComponentForErrorOnRouteToDetailProject,
});

export { Route };
