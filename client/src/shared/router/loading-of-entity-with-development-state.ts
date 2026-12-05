import type { QueryClient, QueryKey } from "@tanstack/react-query";

import type { DefinitionOfEntity } from "@/shared/lib/entity";
import type { IdOfNavigableRoute } from "@/shared/router/ids-of-routes";

import {
  type OptionsOfRouteQuery,
  loadEntityOfRoute,
  loadQueryOfRoute,
  startQueryOfRoute,
} from "@/shared/router/loading-of-resource";

interface PropsOfQueryWithDevelopmentState<TData, TQueryKey extends QueryKey> {
  abortController: AbortController;
  idOfRoute: IdOfNavigableRoute;
  optionsOfQuery: OptionsOfRouteQuery<TData, TQueryKey>;
  preload: boolean;
  queryClient: QueryClient;
}

interface PropsOfLoadEntityWithDevelopmentState<
  TData,
  TQueryKey extends QueryKey,
> extends PropsOfQueryWithDevelopmentState<TData, TQueryKey> {
  definitionOfEntity: DefinitionOfEntity;
}

const loadQueryWithDevelopmentState = async <TData, TQueryKey extends QueryKey>(
  props: PropsOfQueryWithDevelopmentState<TData, TQueryKey>,
): Promise<TData | null> => {
  if (!import.meta.env.DEV) {
    return await loadQueryOfRoute(props);
  }

  const { loadQueryWithDevelopmentStateInDevelopment } =
    await import("@/shared/router/loading-of-entity-with-development-state.dev");

  return await loadQueryWithDevelopmentStateInDevelopment(props);
};

const startQueryWithDevelopmentState = async <TData, TQueryKey extends QueryKey>(
  props: PropsOfQueryWithDevelopmentState<TData, TQueryKey>,
): Promise<null> => {
  if (!import.meta.env.DEV) {
    startQueryOfRoute(props);
    return null;
  }

  const { startQueryWithDevelopmentStateInDevelopment } =
    await import("@/shared/router/loading-of-entity-with-development-state.dev");

  return await startQueryWithDevelopmentStateInDevelopment(props);
};

const loadEntityWithDevelopmentState = async <TData, TQueryKey extends QueryKey>(
  props: PropsOfLoadEntityWithDevelopmentState<TData, TQueryKey>,
): Promise<TData | null> => {
  if (!import.meta.env.DEV) {
    return await loadEntityOfRoute(props);
  }

  const { loadEntityWithDevelopmentStateInDevelopment } =
    await import("@/shared/router/loading-of-entity-with-development-state.dev");

  return await loadEntityWithDevelopmentStateInDevelopment(props);
};

export type { PropsOfLoadEntityWithDevelopmentState, PropsOfQueryWithDevelopmentState };
export {
  loadEntityWithDevelopmentState,
  loadQueryWithDevelopmentState,
  startQueryWithDevelopmentState,
};
