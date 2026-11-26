import { useSuspenseQuery } from "@tanstack/react-query";
import { type ErrorComponentProps, createFileRoute } from "@tanstack/react-router";

import { queriesOfProject } from "@/features/projects/api/project.queries";
import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { PageToEditPrototype } from "@/features/prototypes/page-to-edit-prototype";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/prototype.definition";
import { Route as PrototypeRoute } from "@/routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { loaderForDevelopmentRouteState } from "@/shared/router/development-route-state";

const ComponentForRouteToEditPrototype = () => {
  const { idOfProject, idOfPrototype } = PrototypeRoute.useParams();
  const { data: project } = useSuspenseQuery(queriesOfProject.detail(idOfProject));
  const { data: prototype } = useSuspenseQuery(
    queriesOfPrototype.detail(idOfProject, idOfPrototype),
  );

  return <PageToEditPrototype project={project} prototype={prototype} />;
};

const ComponentForErrorOnRouteToEditPrototype = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype } = PrototypeRoute.useParams();

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_PROTOTYPE}
      error={error}
      nameOfEntity={DEFINITION_OF_PROTOTYPE.names.singular}
      queryOptions={queriesOfPrototype.detail(idOfProject, idOfPrototype)}
      routeId="/projects/$idOfProject/prototypes/$idOfPrototype/edit"
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype/edit")({
  component: ComponentForRouteToEditPrototype,
  errorComponent: ComponentForErrorOnRouteToEditPrototype,
  loader: loaderForDevelopmentRouteState("/projects/$idOfProject/prototypes/$idOfPrototype/edit"),
});

export { Route };
