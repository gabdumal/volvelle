import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { EditFormOfPrototype } from "@features/prototypes/forms/edit-form-of-prototype";
import { Route as routeOfPrototype } from "@routes/projects/$idOfProject/prototypes/$idOfPrototype/route";
import { Page } from "@shared/components/layout/page";

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

const EditPageOfPrototype = () => {
  const { prototype } = routeOfPrototype.useRouteContext();
  return (
    <Page
      subtitle={`Update this ${PROTOTYPE_DEFINITION.names.singular}'s name and description.`}
      title={`Edit ${PROTOTYPE_DEFINITION.names.singular}`}
    >
      <EditFormOfPrototype key={prototype.id} prototype={prototype} />
    </Page>
  );
};

export { EditPageOfPrototype };
