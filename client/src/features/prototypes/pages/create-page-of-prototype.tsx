import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { CreateFormOfPrototype } from "@features/prototypes/forms/create-form-of-prototype";
import { Route as routeOfProject } from "@routes/projects/$idOfProject/route";
import { Page } from "@shared/components/layout/page";

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

const CreatePageOfPrototype = () => {
  const { project } = routeOfProject.useRouteContext();

  return (
    <Page
      subtitle={`Create a source ${PROTOTYPE_DEFINITION.names.singular} for ${project.name}.`}
      title={`Create ${PROTOTYPE_DEFINITION.names.singular}`}
    >
      <CreateFormOfPrototype idOfProject={project.id} />
    </Page>
  );
};

export { CreatePageOfPrototype };
