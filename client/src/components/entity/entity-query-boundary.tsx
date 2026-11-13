import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { NotLoadedEntity } from "@/components/entity/not-loaded-entity";
import { Skeleton } from "@/components/ui/skeleton";
import { emptyText } from "@/lib/definitions";
import { retryQueryWithErrorToast } from "@/lib/retry-query-with-error-toast";

interface PropsOfEntityQueryBoundary<TEntity> {
  children: (entity: TEntity) => ReactNode;
  domainQuery: UseQueryResult<TEntity>;
  entityNameInSingular: string;
  idOfRecord: string | undefined;
  isNotFoundError: (error: Error) => boolean;
  notFoundFallback: ReactNode;
}

/** Shared loading, not-found, and retry behavior for entity detail pages. */
const EntityQueryBoundary = <TEntity,>({
  children,
  domainQuery,
  entityNameInSingular,
  idOfRecord,
  isNotFoundError,
  notFoundFallback,
}: PropsOfEntityQueryBoundary<TEntity>) => {
  const handleRetry = () => {
    retryQueryWithErrorToast(() => domainQuery.refetch(), entityNameInSingular);
  };

  if (typeof idOfRecord !== "string" || idOfRecord.length === emptyText) {
    return notFoundFallback;
  }

  if (domainQuery.isError && isNotFoundError(domainQuery.error)) {
    return notFoundFallback;
  }

  // Preserve cached data when a background refetch fails with a transient
  // error. A confirmed not-found error still takes precedence over stale data.
  if (typeof domainQuery.data !== "undefined") {
    return children(domainQuery.data);
  }

  if (domainQuery.isPending) {
    return <Skeleton className="h-24" />;
  }

  if (domainQuery.isError) {
    return (
      <NotLoadedEntity
        entityNameInSingular={entityNameInSingular}
        propsOfButton={{
          disabled: domainQuery.isFetching,
          onClick: handleRetry,
        }}
      />
    );
  }

  return null;
};

export type { PropsOfEntityQueryBoundary };
export { EntityQueryBoundary };
