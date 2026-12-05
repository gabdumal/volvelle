import type { QueryKey } from "@tanstack/react-query";

import type {
  PropsOfLoadEntityWithDevelopmentState,
  PropsOfQueryWithDevelopmentState,
} from "@/shared/router/loading-of-entity-with-development-state";

import {
  loadEntityOfRoute,
  loadQueryOfRoute,
  startQueryOfRoute,
} from "@/shared/router/loading-of-resource";
import { applyStateOfDevelopmentRouteForNavigation } from "@/shared/router/state-of-development-route.dev";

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

const loadQueryWithDevelopmentStateInDevelopment = async <TData, TQueryKey extends QueryKey>(
  props: PropsOfQueryWithDevelopmentState<TData, TQueryKey>,
): Promise<TData | null> =>
  await executeAfterDevelopmentState(props, async () => await loadQueryOfRoute(props));

const startQueryWithDevelopmentStateInDevelopment = async <TData, TQueryKey extends QueryKey>(
  props: PropsOfQueryWithDevelopmentState<TData, TQueryKey>,
): Promise<null> =>
  await executeAfterDevelopmentState(props, () => {
    startQueryOfRoute(props);
    return null;
  });

const loadEntityWithDevelopmentStateInDevelopment = async <TData, TQueryKey extends QueryKey>(
  props: PropsOfLoadEntityWithDevelopmentState<TData, TQueryKey>,
): Promise<TData | null> =>
  await executeAfterDevelopmentState(props, async () => await loadEntityOfRoute(props));

export {
  loadEntityWithDevelopmentStateInDevelopment,
  loadQueryWithDevelopmentStateInDevelopment,
  startQueryWithDevelopmentStateInDevelopment,
};
