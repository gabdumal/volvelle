import { Link } from "@tanstack/react-router";

import { useRouteRegistry } from "@/app/router/route-registry-context";
import { EmptyForEntityIsNotFound } from "@/entities/components/empty-for-entity-is-not-found";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
import { CenteredPage } from "@/shared/components/layout/centered-page";

const NotFoundPageOfProject = () => {
  const routeRegistry = useRouteRegistry();

  return (
    <CenteredPage>
      <div>
        <EmptyForEntityIsNotFound
          definition={DEFINITION_OF_PROJECT}
          renderReturn={<Link to={routeRegistry.projects.root.to} />}
        />
      </div>
    </CenteredPage>
  );
};

export { NotFoundPageOfProject };
