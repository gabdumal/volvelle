import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { NotLoadedEntity } from "@/components/entity/not-loaded-entity";
import { Skeleton } from "@/components/ui/skeleton";
import { emptyText } from "@/lib/definitions";
import { retryQueryWithErrorToast } from "@/lib/retry-query-with-error-toast";

interface PropsOfEntityQueryBoundary<TEntity> {
  children: (entity: TEntity) => ReactNode;
  entityId: string | undefined;
  isNotFoundError: (error: Error) => boolean;
  itemNameInSingular: string;
  notFoundFallback: ReactNode;
  query: UseQueryResult<TEntity>;
}

/** Shared loading, not-found, and retry behavior for entity detail pages. */
const EntityQueryBoundary = <TEntity,>({
  children,
  entityId,
  isNotFoundError,
  itemNameInSingular,
  notFoundFallback,
  query,
}: PropsOfEntityQueryBoundary<TEntity>) => {
  const handleRetry = () =>
    retryQueryWithErrorToast(() => query.refetch(), itemNameInSingular);

  if (typeof entityId !== "string" || entityId.length === emptyText) {
    return notFoundFallback;
  }

  if (query.isError && isNotFoundError(query.error)) {
    return notFoundFallback;
  }

  // Preserve cached data when a background refetch fails with a transient
  // error. A confirmed not-found error still takes precedence over stale data.
  if (typeof query.data !== "undefined") {
    return children(query.data);
  }

  if (query.isPending) {
    return <Skeleton className="h-24" />;
  }

  if (query.isError) {
    return (
      <NotLoadedEntity
        itemNameInSingular={itemNameInSingular}
        propsOfButton={{
          disabled: query.isFetching,
          onClick: handleRetry,
        }}
      />
    );
  }

  return null;
};

export type { PropsOfEntityQueryBoundary };
export { EntityQueryBoundary };
