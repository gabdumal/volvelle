import { type QueryKey, useQueryClient, useQueryErrorResetBoundary } from "@tanstack/react-query";
import { isNotFound, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { addErrorToastOfEntityLoading } from "@/shared/components/feedback/loading/messages-for-entity-loading";
import { type DefinitionOfEntity, classifyErrorOfEntityLoad } from "@/shared/lib/entity";
import {
  type OptionsOfRouteQuery,
  type RouteIdOfApplication,
  loadQueryOfRoute,
} from "@/shared/router/resource-loading";

interface PropsOfUseRetryOfRouteOfEntity<TData, TQueryKey extends QueryKey> {
  definitionOfEntity: DefinitionOfEntity;
  nameOfEntity: string;
  queryOptions: OptionsOfRouteQuery<TData, TQueryKey>;
  routeId: RouteIdOfApplication;
}

const useRetryOfRouteOfEntity = <TData, TQueryKey extends QueryKey>({
  definitionOfEntity,
  nameOfEntity,
  queryOptions,
  routeId,
}: PropsOfUseRetryOfRouteOfEntity<TData, TQueryKey>) => {
  const queryClient = useQueryClient();
  const router = useRouter();
  const queryErrorResetBoundary = useQueryErrorResetBoundary();

  useEffect(() => {
    queryErrorResetBoundary.reset();
  }, [queryErrorResetBoundary]);

  const invalidateRoute = async (): Promise<void> => {
    try {
      await router.invalidate({ filter: (match) => match.routeId === routeId });
    } catch (error: unknown) {
      if (!isNotFound(error)) {
        addErrorToastOfEntityLoading({ error, nameOfEntity });
      }
    }
  };

  const retry = async (): Promise<void> => {
    queryErrorResetBoundary.reset();
    queryClient.removeQueries({ exact: true, queryKey: queryOptions.queryKey });

    try {
      await loadQueryOfRoute({ queryClient, queryOptions });
    } catch (error: unknown) {
      const errorClassification = classifyErrorOfEntityLoad(definitionOfEntity, error);

      if (errorClassification !== "load-error") {
        await invalidateRoute();
        return;
      }

      addErrorToastOfEntityLoading({ error, nameOfEntity });
      return;
    }

    await invalidateRoute();
  };

  return retry;
};

export { useRetryOfRouteOfEntity };
export type { PropsOfUseRetryOfRouteOfEntity };
