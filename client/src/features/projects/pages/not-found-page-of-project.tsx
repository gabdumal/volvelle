import { useRouteRegistry } from "@app/router/route-registry-context";
import { EmptyForEntityIsNotFound } from "@entities/components/empty-for-entity-is-not-found";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { CenteredPage } from "@shared/components/layout/centered-page";
import { Link } from "@tanstack/react-router";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

const NotFoundPageOfProject = () => {
  const routeRegistry = useRouteRegistry();

  return (
    <CenteredPage>
      <div>
        <EmptyForEntityIsNotFound
          definition={PROJECT_DEFINITION}
          renderReturn={<Link to={routeRegistry.projects.root.to} />}
        />
      </div>
    </CenteredPage>
  );
};

export { NotFoundPageOfProject };
