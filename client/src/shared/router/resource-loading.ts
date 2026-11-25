import type { QueryClient, QueryKey, UseSuspenseQueryOptions } from "@tanstack/react-query";

import { type RegisteredRouter, type RouteIds, notFound } from "@tanstack/react-router";

import { type DefinitionOfEntity, classifyErrorOfEntityLoad } from "@/shared/lib/entity";

type OptionsOfRouteQuery<TData, TQueryKey extends QueryKey> = Pick<
  UseSuspenseQueryOptions<TData, Error, TData, TQueryKey>,
  "queryFn" | "queryKey"
>;

interface PropsOfLoadQueryOfRoute<TData, TQueryKey extends QueryKey> {
  queryClient: QueryClient;
  queryOptions: OptionsOfRouteQuery<TData, TQueryKey>;
}

type RouteIdOfApplication = RouteIds<RegisteredRouter["routeTree"]>;

interface PropsOfLoadEntityOfRoute<
  TData,
  TQueryKey extends QueryKey,
> extends PropsOfLoadQueryOfRoute<TData, TQueryKey> {
  definitionOfEntity: DefinitionOfEntity;
  routeId: RouteIdOfApplication;
}

const loadQueryOfRoute = async <TData, TQueryKey extends QueryKey>({
  queryClient,
  queryOptions,
}: PropsOfLoadQueryOfRoute<TData, TQueryKey>): Promise<TData> =>
  await queryClient.query({ ...queryOptions, staleTime: Infinity });

const startQueryOfRoute = <TData, TQueryKey extends QueryKey>(
  props: PropsOfLoadQueryOfRoute<TData, TQueryKey>,
): void => {
  // The query cache retains failures; the observing Suspense query forwards them to the route error boundary.
  loadQueryOfRoute(props).catch(() => null);
};

const loadEntityOfRoute = async <TData, TQueryKey extends QueryKey>({
  definitionOfEntity,
  queryClient,
  queryOptions,
  routeId,
}: PropsOfLoadEntityOfRoute<TData, TQueryKey>): Promise<null> => {
  try {
    await loadQueryOfRoute({ queryClient, queryOptions });
    return null;
  } catch (error: unknown) {
    const errorClassification = classifyErrorOfEntityLoad(definitionOfEntity, error);

    switch (errorClassification) {
      case "not-found": {
        throw notFound({ routeId });
      }
      case "load-error":
      case "unexpected": {
        if (error instanceof Error) {
          throw error;
        }

        throw new Error("An unexpected error occurred while loading the resource.", {
          cause: error,
        });
      }
      default: {
        throw new Error("An unknown resource loading error classification was returned.", {
          cause: error,
        });
      }
    }
  }
};

export { loadEntityOfRoute, loadQueryOfRoute, startQueryOfRoute };
export type { OptionsOfRouteQuery, RouteIdOfApplication };
