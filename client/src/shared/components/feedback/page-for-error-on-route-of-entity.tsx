import type { QueryKey } from "@tanstack/react-query";

import { ErrorComponent as TanstackErrorComponent } from "@tanstack/react-router";

import type { OptionsOfRouteQuery, RouteIdOfApplication } from "@/shared/router/resource-loading";

import { CenteredPage } from "@/shared/components/layout/centered-page";
import { useRetryOfRouteOfEntity } from "@/shared/hooks/use-retry-of-route-of-entity";
import { type DefinitionOfEntity, classifyErrorOfEntityLoad } from "@/shared/lib/entity";

import { EmptyForEntityIsNotLoaded } from "./empty-for-entity-is-not-loaded";

interface PropsOfPageForErrorOnRouteOfEntity<TData, TQueryKey extends QueryKey> {
  definitionOfEntity: DefinitionOfEntity;
  error: unknown;
  nameOfEntity: string;
  queryOptions: OptionsOfRouteQuery<TData, TQueryKey>;
  routeId: RouteIdOfApplication;
}

const PageForEntityIsNotLoaded = <TData, TQueryKey extends QueryKey>({
  definitionOfEntity,
  nameOfEntity,
  queryOptions,
  routeId,
}: Omit<PropsOfPageForErrorOnRouteOfEntity<TData, TQueryKey>, "error">) => {
  const onRetry = useRetryOfRouteOfEntity({
    definitionOfEntity,
    nameOfEntity,
    queryOptions,
    routeId,
  });

  return (
    <CenteredPage>
      <div>
        <EmptyForEntityIsNotLoaded nameOfEntity={nameOfEntity} onRetry={onRetry} />
      </div>
    </CenteredPage>
  );
};

const PageForErrorOnRouteOfEntity = <TData, TQueryKey extends QueryKey>({
  definitionOfEntity,
  error,
  nameOfEntity,
  queryOptions,
  routeId,
}: PropsOfPageForErrorOnRouteOfEntity<TData, TQueryKey>) => {
  const errorClassification = classifyErrorOfEntityLoad(definitionOfEntity, error);

  if (errorClassification !== "load-error") {
    return (
      <CenteredPage>
        <div>
          <TanstackErrorComponent error={error} />
        </div>
      </CenteredPage>
    );
  }

  return (
    <PageForEntityIsNotLoaded
      definitionOfEntity={definitionOfEntity}
      nameOfEntity={nameOfEntity}
      queryOptions={queryOptions}
      routeId={routeId}
    />
  );
};

export { PageForErrorOnRouteOfEntity };
export type { PropsOfPageForErrorOnRouteOfEntity };
