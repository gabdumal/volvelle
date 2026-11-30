import type { QueryClient, QueryKey, UseSuspenseQueryOptions } from "@tanstack/react-query";

import { notFound } from "@tanstack/react-router";

import type { IdOfRouteOfApplication } from "@/shared/router/ids-of-routes";

import { type DefinitionOfEntity, classifyErrorOfEntityLoad } from "@/shared/lib/entity";

type OptionsOfRouteQuery<TData, TQueryKey extends QueryKey> = Pick<
  UseSuspenseQueryOptions<TData, Error, TData, TQueryKey>,
  "queryFn" | "queryKey"
>;

interface PropsOfLoadQueryOfRoute<TData, TQueryKey extends QueryKey> {
  optionsOfQuery: OptionsOfRouteQuery<TData, TQueryKey>;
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
  // The query cache retains failures; the observing Suspense query forwards them to the route error boundary.
  loadQueryOfRoute(props).catch(() => null);
};

const loadEntityOfRoute = async <TData, TQueryKey extends QueryKey>({
  definitionOfEntity,
  idOfRoute,
  optionsOfQuery,
  queryClient,
}: PropsOfLoadEntityOfRoute<TData, TQueryKey>): Promise<null> => {
  try {
    await loadQueryOfRoute({ optionsOfQuery, queryClient });
    return null;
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

export { loadEntityOfRoute, loadQueryOfRoute, startQueryOfRoute };
export type { OptionsOfRouteQuery, IdOfRouteOfApplication };
