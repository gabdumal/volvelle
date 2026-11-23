import { useRouteRegistry } from "@app/router/route-registry-context";
import { EmptyForEntityIsNotFound } from "@entities/components/empty-for-entity-is-not-found";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { CenteredPage } from "@shared/components/layout/centered-page";
import { Link, useParams } from "@tanstack/react-router";

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

const NotFoundPageOfPrototype = () => {
  const routeRegistry = useRouteRegistry();
  const { idOfProject } = useParams({ from: routeRegistry.projects.prototypes.detail.id });

  return (
    <CenteredPage>
      <div>
        <EmptyForEntityIsNotFound
          definition={PROTOTYPE_DEFINITION}
          renderReturn={
            <Link params={{ idOfProject }} to={routeRegistry.projects.prototypes.root.to} />
          }
        />
      </div>
    </CenteredPage>
  );
};

export { NotFoundPageOfPrototype };
