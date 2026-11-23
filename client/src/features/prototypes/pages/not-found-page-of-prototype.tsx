import { Link, useParams } from "@tanstack/react-router";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { EmptyForEntityIsNotFound } from "@/entities/components/empty-for-entity-is-not-found";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";
import { CenteredPage } from "@/shared/components/layout/centered-page";

const NotFoundPageOfPrototype = () => {
  const routeRegistry = useRouteRegistry();
  const { idOfProject } = useParams({ from: routeRegistry.projects.prototypes.detail.id });

  return (
    <CenteredPage>
      <div>
        <EmptyForEntityIsNotFound
          definition={DEFINITION_OF_PROTOTYPE}
          renderReturn={
            <Link params={{ idOfProject }} to={routeRegistry.projects.prototypes.root.to} />
          }
        />
      </div>
    </CenteredPage>
  );
};

export { NotFoundPageOfPrototype };
