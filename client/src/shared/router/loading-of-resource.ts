import type {
  InfiniteData,
  InfiniteQueryExecuteOptions,
  QueryClient,
  QueryKey,
  UseSuspenseQueryOptions,
} from "@tanstack/react-query";

import { notFound } from "@tanstack/react-router";

import type { IdOfRouteOfApplication } from "@/shared/router/ids-of-routes";

import { type DefinitionOfEntity, classifyErrorOfEntityLoad } from "@/shared/lib/entity";

type OptionsOfRouteQuery<TData, TQueryKey extends QueryKey> = Pick<
  UseSuspenseQueryOptions<TData, Error, TData, TQueryKey>,
  "queryFn" | "queryKey"
> & {
  getNextPageParam?: never;
  getPreviousPageParam?: never;
  initialPageParam?: never;
};

interface PropsOfLoadQueryOfRoute<TData, TQueryKey extends QueryKey> {
  optionsOfQuery: OptionsOfRouteQuery<TData, TQueryKey>;
  queryClient: QueryClient;
}

interface PropsOfStartInfiniteQueryOfRoute<
  TQueryFnData,
  TQueryKey extends QueryKey,
  TPageParam,
  TData,
> {
  optionsOfQuery: InfiniteQueryExecuteOptions<TQueryFnData, Error, TData, TQueryKey, TPageParam>;
  queryClient: QueryClient;
}

interface PropsOfLoadEntityOfRoute<
  TData,
  TQueryKey extends QueryKey,
> extends PropsOfLoadQueryOfRoute<TData, TQueryKey> {
  definitionOfEntity: DefinitionOfEntity;
  idOfRoute: IdOfRouteOfApplication;
}

const loadQueryOfRoute = async <TData, TQueryKey extends QueryKey>({
  optionsOfQuery,
  queryClient,
}: PropsOfLoadQueryOfRoute<TData, TQueryKey>): Promise<TData> =>
  await queryClient.query({ ...optionsOfQuery, staleTime: Infinity });

const startQueryOfRoute = <TData, TQueryKey extends QueryKey>(
  props: PropsOfLoadQueryOfRoute<TData, TQueryKey>,
): void => {
  // Keep failures in the query cache so the observing useQuery or useSuspenseQuery
  // can present the appropriate local or route-level feedback.
  loadQueryOfRoute(props).catch(() => null);
};

const isInfiniteData = (value: unknown): value is InfiniteData<unknown> => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  return (
    "pages" in value &&
    Array.isArray(value.pages) &&
    "pageParams" in value &&
    Array.isArray(value.pageParams)
  );
};

const startInfiniteQueryOfRoute = async <
  TQueryFnData,
  TQueryKey extends QueryKey,
  TPageParam,
  TData,
>({
  optionsOfQuery,
  queryClient,
}: PropsOfStartInfiniteQueryOfRoute<TQueryFnData, TQueryKey, TPageParam, TData>): Promise<void> => {
  // Repair a cache entry created when a single-page query was loaded as an infinite query.
  const cachedData: unknown = queryClient.getQueryData(optionsOfQuery.queryKey);
  if (typeof cachedData !== "undefined" && !isInfiniteData(cachedData)) {
    queryClient.removeQueries({ exact: true, queryKey: optionsOfQuery.queryKey });
  }

  // Infinite queries must be fetched through the infinite-query API so the cache
  // stores { pages, pageParams }, rather than a single page response.
  await queryClient.infiniteQuery({ ...optionsOfQuery, staleTime: Infinity });
};

const loadEntityOfRoute = async <TData, TQueryKey extends QueryKey>({
  definitionOfEntity,
  idOfRoute,
  optionsOfQuery,
  queryClient,
}: PropsOfLoadEntityOfRoute<TData, TQueryKey>): Promise<TData> => {
  try {
    return await loadQueryOfRoute({ optionsOfQuery, queryClient });
  } catch (error: unknown) {
    const classificationOfError = classifyErrorOfEntityLoad(definitionOfEntity, error);

    switch (classificationOfError) {
      case "not-found": {
        throw notFound({ routeId: idOfRoute });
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

export { loadEntityOfRoute, loadQueryOfRoute, startInfiniteQueryOfRoute, startQueryOfRoute };
export type { OptionsOfRouteQuery, IdOfRouteOfApplication };
