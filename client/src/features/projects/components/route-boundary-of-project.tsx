import { IconRefresh } from "@tabler/icons-react";
import { Link, Outlet, useOutletContext, useParams } from "react-router";

import type { DtoOfProject } from "@/shared/api/tauri";

import { BoundaryOfQuerySuspense } from "@/components/boundaries-of-query";
import { DestructiveAlert } from "@/components/destructive-alert";
import { EmptyForEntityIsNotFound } from "@/components/empty/empty-for-entity-is-not-found";
import { EmptyForEntityIsNotLoaded } from "@/components/empty/empty-for-entity-is-not-loaded";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { emptyText } from "@/lib/definitions";
import { retryQueryWithErrorToast } from "@/lib/retry-query-with-error-toast";

import { isNotFoundTheErrorOfProject } from "../api/api-of-project";
import { useDetailQueryOfProject } from "../api/queries-of-project";
import {
  pathsOfProject,
  presentationOfProject,
} from "../presentation/presentation-of-project";

const EmptyForProjectIsNotFound = () => (
  <EmptyForEntityIsNotFound
    nameOfEntityInPlural={presentationOfProject.entity.name.plural}
    nameOfEntityInSingular={presentationOfProject.entity.name.singular}
    propsOfButton={{
      render: <Link to={pathsOfProject.list} />,
    }}
  />
);

const RouteContentOfProject = ({ idOfProject }: { idOfProject: string }) => {
  const queryOfProject = useDetailQueryOfProject(idOfProject);

  if (
    queryOfProject.isRefetchError &&
    isNotFoundTheErrorOfProject(queryOfProject.error)
  ) {
    return <EmptyForProjectIsNotFound />;
  }

  const handleRetry = () => {
    retryQueryWithErrorToast(
      async () => queryOfProject.refetch(),
      presentationOfProject.entity.name.singular,
    );
  };

  return (
    <>
      {queryOfProject.isRefetchError && (
        <div className="w-full px-4 pt-4">
          <DestructiveAlert
            action={
              <Button
                disabled={queryOfProject.isFetching}
                onClick={handleRetry}
                size="sm"
                variant="outline"
              >
                <IconRefresh />
                {queryOfProject.isFetching ? "Refreshing..." : "Try again"}
              </Button>
            }
            description="Could not refresh this Project. Showing the last loaded details."
            title="Unable to refresh"
          />
        </div>
      )}
      <Outlet context={queryOfProject.data} />
    </>
  );
};

const RouteBoundaryOfProject = () => {
  const { idOfProject } = useParams<{ idOfProject: string }>();

  if (typeof idOfProject !== "string" || idOfProject.length === emptyText) {
    return <EmptyForProjectIsNotFound />;
  }

  return (
    <BoundaryOfQuerySuspense
      key={idOfProject}
      fallback={<Skeleton className="h-24 w-full" />}
      renderError={(error, retry) =>
        isNotFoundTheErrorOfProject(error) ? (
          <EmptyForProjectIsNotFound />
        ) : (
          <EmptyForEntityIsNotLoaded
            nameOfEntityInSingular={presentationOfProject.entity.name.singular}
            propsOfButton={{
              onClick: retry,
            }}
          />
        )
      }
    >
      <RouteContentOfProject idOfProject={idOfProject} />
    </BoundaryOfQuerySuspense>
  );
};

const useRouteContextOfProject = () => useOutletContext<DtoOfProject>();

export { RouteBoundaryOfProject, useRouteContextOfProject };
