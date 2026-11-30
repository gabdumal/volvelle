import type { QueryKey } from "@tanstack/react-query";

import type {
  IdOfRouteOfApplication,
  OptionsOfRouteQuery,
} from "@/shared/router/loading-of-resource";

import { EmptyStateForEntityLoadingError } from "@/shared/components/feedback/loading/empty-state-for-entity-loading-error";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { useRetryOfRouteOfEntity } from "@/shared/hooks/use-retry-of-route-of-entity";
import { type DefinitionOfEntity, classifyErrorOfEntityLoad } from "@/shared/lib/entity";

import { PageForUnknownError } from "./page-for-unknown-error";

interface PropsOfPageForErrorOnRouteOfEntity<TData, TQueryKey extends QueryKey> {
  definitionOfEntity: DefinitionOfEntity;
  error: unknown;
  idOfRoute: IdOfRouteOfApplication;
  nameOfEntity: string;
  optionsOfQuery: OptionsOfRouteQuery<TData, TQueryKey>;
}

const PageForEntityLoadingError = <TData, TQueryKey extends QueryKey>({
  definitionOfEntity,
  idOfRoute,
  nameOfEntity,
  optionsOfQuery,
}: Omit<PropsOfPageForErrorOnRouteOfEntity<TData, TQueryKey>, "error">) => {
  const onRetry = useRetryOfRouteOfEntity({
    definitionOfEntity,
    idOfRoute,
    nameOfEntity,
    optionsOfQuery,
  });

  return (
    <PageWithCenteredContent>
      <div>
        <EmptyStateForEntityLoadingError nameOfEntity={nameOfEntity} onRetry={onRetry} />
      </div>
    </PageWithCenteredContent>
  );
};

const PageForErrorOnRouteOfEntity = <TData, TQueryKey extends QueryKey>({
  definitionOfEntity,
  error,
  idOfRoute,
  nameOfEntity,
  optionsOfQuery,
}: PropsOfPageForErrorOnRouteOfEntity<TData, TQueryKey>) => {
  const classificationOfError = classifyErrorOfEntityLoad(definitionOfEntity, error);

  if (classificationOfError === "load-error") {
    return (
      <PageForEntityLoadingError
        definitionOfEntity={definitionOfEntity}
        idOfRoute={idOfRoute}
        nameOfEntity={nameOfEntity}
        optionsOfQuery={optionsOfQuery}
      />
    );
  }

  return <PageForUnknownError error={error} />;
};

export { PageForErrorOnRouteOfEntity };
export type { PropsOfPageForErrorOnRouteOfEntity };
