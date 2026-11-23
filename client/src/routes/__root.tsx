import type { RouteContextOfApplication } from "@app/router/route-context";

import { StateOfBoundaryOfQueryError } from "@shared/components/feedback/query-error";
import { AppLayout } from "@shared/components/navigation/app-layout";
import { createRootRouteWithContext } from "@tanstack/react-router";

const Route = createRootRouteWithContext<RouteContextOfApplication>()({
  component: AppLayout,
  errorComponent: ({ error }) => (
    <AppLayout>
      <StateOfBoundaryOfQueryError error={error} />
    </AppLayout>
  ),
});

export { Route };
