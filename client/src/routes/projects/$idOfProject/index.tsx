import { createFileRoute } from "@tanstack/react-router";

import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";
import { EmptyForProjectIsNotLoaded } from "@/features/projects/components/empty-for-project-is-not-loaded";
import { SkeletonOfDetailOfProject } from "@/features/projects/components/skeleton-of-detail-of-project";
import { DetailPageOfProject } from "@/features/projects/pages/detail-page-of-project";
import { BoundaryOfQuerySuspense } from "@/shared/components/feedback/query-boundary";
import { useRetryOfEntityRoute } from "@/shared/hooks/use-retry-of-entity-route";

const DetailPageOfProjectWithBoundary = () => {
  const handleRetry = useRetryOfEntityRoute(DEFINITION_OF_PROJECT);

  return (
    <BoundaryOfQuerySuspense
      fallback={<SkeletonOfDetailOfProject />}
      renderError={(_error, retry) => (
        <EmptyForProjectIsNotLoaded
          onRetry={() => {
            handleRetry(retry);
          }}
        />
      )}
    >
      <DetailPageOfProject />
    </BoundaryOfQuerySuspense>
  );
};

const Route = createFileRoute("/projects/$idOfProject/")({
  component: DetailPageOfProjectWithBoundary,
});

export { Route };
