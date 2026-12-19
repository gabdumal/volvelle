import type { QueryClient, QueryKey, UseSuspenseQueryOptions } from "@tanstack/react-query";

import { notFound } from "@tanstack/react-router";

import type { IdOfRouteOfApplication } from "@/shared/router/ids-of-routes";

import { type DefinitionOfEntity, classifyErrorOfEntityLoad } from "@/shared/lib/entity";

type OptionsOfRouteQuery<TData, TQueryKey extends QueryKey> = Pick<
  UseSuspenseQueryOptions<TData, Error, TData, TQueryKey>,
  "queryFn" | "queryKey"
>;

interface PropsOfLoadEntityForRoute<TData, TQueryKey extends QueryKey> {
  definitionOfEntity: DefinitionOfEntity;
  idOfRoute: IdOfRouteOfApplication;
  optionsOfQuery: OptionsOfRouteQuery<TData, TQueryKey>;
  queryClient: QueryClient;
}

const loadEntityForRoute = async <TData, TQueryKey extends QueryKey>({
  definitionOfEntity,
  idOfRoute,
  optionsOfQuery,
  queryClient,
}: PropsOfLoadEntityForRoute<TData, TQueryKey>): Promise<TData> => {
  try {
    return await queryClient.query(optionsOfQuery);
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

export { loadEntityForRoute };
export type { OptionsOfRouteQuery, IdOfRouteOfApplication };
