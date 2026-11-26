import { IconArrowLeft, IconZoomCancel } from "@tabler/icons-react";
import {
  type ErrorComponentProps,
  Link,
  Outlet,
  createFileRoute,
  useParams,
} from "@tanstack/react-router";
import { z } from "zod";

import { queriesOfPrototype } from "@/features/prototypes/api/prototype.queries";
import { DEFINITION_OF_PROTOTYPE } from "@/features/prototypes/prototype.definition";
import { EmptyDashed } from "@/shared/components/feedback/empty-dashed";
import { PageForErrorOnRouteOfEntity } from "@/shared/components/feedback/error/page-for-error-on-route-of-entity";
import { ButtonsContainer } from "@/shared/components/layout/buttons-container";
import { CenteredPage } from "@/shared/components/layout/centered-page";
import { Button } from "@/shared/components/ui/button";
import { applyDevelopmentRouteStateForNavigation } from "@/shared/router/development-route-state";
import { loadEntityOfRoute } from "@/shared/router/resource-loading";

const SEARCH_SCHEMA_OF_PROTOTYPE_DETAIL = z.object({
  tab: z.enum(["overview", "variants"]).optional().catch("overview"),
});

const PageForPrototypeIsNotFound = () => {
  const { idOfProject } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype",
  });

  return (
    <CenteredPage>
      <div>
        <EmptyDashed
          action={
            <ButtonsContainer>
              <Button
                nativeButton={false}
                render={<Link params={{ idOfProject }} to="/projects/$idOfProject" />}
                size="sm"
              >
                <IconArrowLeft aria-hidden="true" />
                Return to project
              </Button>
            </ButtonsContainer>
          }
          description="The requested prototype does not exist or may have been deleted."
          icon={<IconZoomCancel />}
          title="Prototype not found"
        />
      </div>
    </CenteredPage>
  );
};

const ComponentForErrorOnRouteOfPrototype = ({ error }: ErrorComponentProps) => {
  const { idOfProject, idOfPrototype } = useParams({
    from: "/projects/$idOfProject/prototypes/$idOfPrototype",
  });

  return (
    <PageForErrorOnRouteOfEntity
      definitionOfEntity={DEFINITION_OF_PROTOTYPE}
      error={error}
      nameOfEntity={DEFINITION_OF_PROTOTYPE.names.singular}
      queryOptions={queriesOfPrototype.detail(idOfProject, idOfPrototype)}
      routeId="/projects/$idOfProject/prototypes/$idOfPrototype"
    />
  );
};

const Route = createFileRoute("/projects/$idOfProject/prototypes/$idOfPrototype")({
  component: Outlet,
  errorComponent: ComponentForErrorOnRouteOfPrototype,
  loader: async ({ abortController, context, params, preload }) => {
    const wasDevelopmentPendingCancelled = await applyDevelopmentRouteStateForNavigation({
      abortController,
      preload,
      routeId: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });

    if (wasDevelopmentPendingCancelled) {
      return null;
    }

    return await loadEntityOfRoute({
      definitionOfEntity: DEFINITION_OF_PROTOTYPE,
      queryClient: context.queryClient,
      queryOptions: queriesOfPrototype.detail(params.idOfProject, params.idOfPrototype),
      routeId: "/projects/$idOfProject/prototypes/$idOfPrototype",
    });
  },
  notFoundComponent: PageForPrototypeIsNotFound,
  validateSearch: SEARCH_SCHEMA_OF_PROTOTYPE_DETAIL,
});

export { Route };
