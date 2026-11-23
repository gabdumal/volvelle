import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";
import { EmptyForProjectIsNotLoaded } from "@features/projects/components/empty-for-project-is-not-loaded";
import { SkeletonOfDetailOfProject } from "@features/projects/components/skeleton-of-detail-of-project";
import { DetailPageOfProject } from "@features/projects/pages/detail-page-of-project";
import { BoundaryOfQuerySuspense } from "@shared/components/feedback/query-boundary";
import { toast } from "@shared/components/ui/toast";
import { getMessageOfError } from "@shared/lib/errors";
import { createFileRoute, useRouter } from "@tanstack/react-router";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

const DetailPageOfProjectWithBoundary = () => {
  const router = useRouter();

  return (
    <BoundaryOfQuerySuspense
      fallback={<SkeletonOfDetailOfProject />}
      renderError={(_error, retry) => (
        <EmptyForProjectIsNotLoaded
          onRetry={() => {
            router
              .invalidate()
              .then(retry)
              .catch((error: unknown) => {
                toast.add({
                  description: getMessageOfError(
                    error,
                    `Please try loading the ${PROJECT_DEFINITION.names.singular} again.`,
                  ),
                  title: `Could not reload the ${PROJECT_DEFINITION.names.singular}`,
                  type: "error",
                });
              });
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
