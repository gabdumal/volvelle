import { Link } from "@tanstack/react-router";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { PageOfEntityIsNotFound } from "@/entities/components/page-of-entity-is-not-found";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";

const NotFoundPageOfProject = () => {
  const routeRegistry = useRouteRegistry();

  return (
    <PageOfEntityIsNotFound
      definition={DEFINITION_OF_PROJECT}
      renderReturn={<Link to={routeRegistry.projects.root.to} />}
    />
  );
};

export { NotFoundPageOfProject };
