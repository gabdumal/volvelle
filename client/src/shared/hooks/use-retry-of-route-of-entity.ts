import { type QueryKey, useQueryClient, useQueryErrorResetBoundary } from "@tanstack/react-query";
import { isNotFound, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { addErrorNotificationForEntityLoading } from "@/shared/components/feedback/notifications/add-error-notification-for-entity-loading";
import { type DefinitionOfEntity, classifyErrorOfEntityLoad } from "@/shared/lib/entity";
import {
  type IdOfRouteOfApplication,
  type OptionsOfRouteQuery,
  loadQueryOfRoute,
} from "@/shared/router/loading-of-resource";

interface PropsOfUseRetryOfRouteOfEntity<TData, TQueryKey extends QueryKey> {
  definitionOfEntity: DefinitionOfEntity;
  idOfRoute: IdOfRouteOfApplication;
  nameOfEntity: string;
  optionsOfQuery: OptionsOfRouteQuery<TData, TQueryKey>;
}

const useRetryOfRouteOfEntity = <TData, TQueryKey extends QueryKey>({
  definitionOfEntity,
  idOfRoute,
  nameOfEntity,
  optionsOfQuery,
}: PropsOfUseRetryOfRouteOfEntity<TData, TQueryKey>) => {
  const queryClient = useQueryClient();
  const router = useRouter();
  const boundaryForResettingQueryError = useQueryErrorResetBoundary();

  useEffect(() => {
    boundaryForResettingQueryError.reset();
  }, [boundaryForResettingQueryError]);

  const invalidateRoute = async (): Promise<void> => {
    try {
      await router.invalidate({ filter: (match) => match.routeId === idOfRoute });
    } catch (error: unknown) {
      if (!isNotFound(error)) {
        addErrorNotificationForEntityLoading({ error, nameOfEntity });
      }
    }
  };

  const retry = async (): Promise<void> => {
    boundaryForResettingQueryError.reset();
    queryClient.removeQueries({ exact: true, queryKey: optionsOfQuery.queryKey });

    try {
      await loadQueryOfRoute({ optionsOfQuery, queryClient });
    } catch (error: unknown) {
      const classificationOfError = classifyErrorOfEntityLoad(definitionOfEntity, error);

      if (classificationOfError !== "load-error") {
        await invalidateRoute();
        return;
      }

      addErrorNotificationForEntityLoading({ error, nameOfEntity });
      return;
    }

    await invalidateRoute();
  };

  return retry;
};

export { useRetryOfRouteOfEntity };
export type { PropsOfUseRetryOfRouteOfEntity };
