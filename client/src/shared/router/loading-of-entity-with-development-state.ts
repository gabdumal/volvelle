import type { QueryClient, QueryKey } from "@tanstack/react-query";

import type { DefinitionOfEntity } from "@/shared/lib/entity";
import type { IdOfNavigableRoute } from "@/shared/router/ids-of-routes";

import {
  type OptionsOfRouteQuery,
  loadEntityOfRoute,
  loadQueryOfRoute,
  startQueryOfRoute,
} from "@/shared/router/loading-of-resource";
import { applyStateOfDevelopmentRouteForNavigation } from "@/shared/router/state-of-development-route";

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

const executeAfterDevelopmentState = async <TData>(
  {
    abortController,
    idOfRoute,
    preload,
  }: Pick<
    PropsOfQueryWithDevelopmentState<unknown, QueryKey>,
    "abortController" | "idOfRoute" | "preload"
  >,
  execute: () => Promise<TData> | TData,
): Promise<TData | null> => {
  const wasDevelopmentPendingCancelled = await applyStateOfDevelopmentRouteForNavigation({
    abortController,
    idOfRoute,
    preload,
  });

  if (wasDevelopmentPendingCancelled) {
    return null;
  }

  return await execute();
};

/** Executes a route query only after applying the foreground navigation development override. */
const loadQueryWithDevelopmentState = async <TData, TQueryKey extends QueryKey>(
  props: PropsOfQueryWithDevelopmentState<TData, TQueryKey>,
): Promise<TData | null> =>
  await executeAfterDevelopmentState(
    props,
    async () =>
      await loadQueryOfRoute({
        optionsOfQuery: props.optionsOfQuery,
        queryClient: props.queryClient,
      }),
  );

/** Starts a non-blocking route query after applying the development override. */
const startQueryWithDevelopmentState = async <TData, TQueryKey extends QueryKey>(
  props: PropsOfQueryWithDevelopmentState<TData, TQueryKey>,
): Promise<null> =>
  await executeAfterDevelopmentState(props, () => {
    startQueryOfRoute({ optionsOfQuery: props.optionsOfQuery, queryClient: props.queryClient });
    return null;
  });

/** Applies the local development route override before loading a route's resource. */
const loadEntityWithDevelopmentState = async <TData, TQueryKey extends QueryKey>({
  abortController,
  definitionOfEntity,
  idOfRoute,
  optionsOfQuery,
  preload,
  queryClient,
}: PropsOfLoadEntityWithDevelopmentState<TData, TQueryKey>): Promise<TData | null> =>
  await executeAfterDevelopmentState(
    { abortController, idOfRoute, preload },
    async () =>
      await loadEntityOfRoute({
        definitionOfEntity,
        idOfRoute,
        optionsOfQuery,
        queryClient,
      }),
  );

export {
  loadEntityWithDevelopmentState,
  loadQueryWithDevelopmentState,
  startQueryWithDevelopmentState,
};
