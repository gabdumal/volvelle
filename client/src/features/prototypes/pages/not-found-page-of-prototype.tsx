import { Link, useParams } from "@tanstack/react-router";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { PageOfEntityIsNotFound } from "@/entities/components/page-of-entity-is-not-found";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";

const NotFoundPageOfPrototype = () => {
  const routeRegistry = useRouteRegistry();
  const { idOfProject } = useParams({ from: routeRegistry.projects.prototypes.detail.id });

  return (
    <PageOfEntityIsNotFound
      definition={DEFINITION_OF_PROTOTYPE}
      renderReturn={
        <Link params={{ idOfProject }} to={routeRegistry.projects.prototypes.root.to} />
      }
    />
  );
};

export { NotFoundPageOfPrototype };
