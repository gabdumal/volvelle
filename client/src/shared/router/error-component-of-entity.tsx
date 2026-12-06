import type { QueryKey } from "@tanstack/react-query";

import type { PropsOfReturnToParentAction } from "@/shared/components/feedback/states/return-to-parent-action";
import type {
  IdOfRouteOfApplication,
  OptionsOfRouteQuery,
} from "@/shared/router/loading-of-resource";

import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfMissingEntity } from "@/shared/components/feedback/states/state-of-missing-entity";
import { StateOfUnexpectedError } from "@/shared/components/feedback/states/state-of-unexpected-error";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { useRetryOfRouteOfEntity } from "@/shared/hooks/use-retry-of-route-of-entity";
import { type DefinitionOfEntity, classifyErrorOfEntityLoad } from "@/shared/lib/entity";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfErrorComponentOfEntity<TData, TQueryKey extends QueryKey> {
  definitionOfEntity: DefinitionOfEntity;
  error: unknown;
  idOfRoute: IdOfRouteOfApplication;
  nameOfEntity: string;
  optionsOfQuery: OptionsOfRouteQuery<TData, TQueryKey>;
  returnToParent: PropsOfReturnToParentAction;
}

const ErrorComponentOfEntity = <TData, TQueryKey extends QueryKey>({
  definitionOfEntity,
  error,
  idOfRoute,
  nameOfEntity,
  optionsOfQuery,
  returnToParent,
}: PropsOfErrorComponentOfEntity<TData, TQueryKey>) => {
  const onRetry = useRetryOfRouteOfEntity({
    definitionOfEntity,
    idOfRoute,
    optionsOfQuery,
  });
  const classificationOfError = classifyErrorOfEntityLoad(definitionOfEntity, error);

  if (classificationOfError === "load-error") {
    return (
      <PageWithCenteredContent>
        <StateOfDataLoadingError
          description={`It was not possible to load your ${nameOfEntity}. Check the application status and try again.`}
          error={error}
          onRetry={onRetry}
          returnToParent={returnToParent}
          title={`${capitalizeFirst(nameOfEntity)} could not be loaded`}
        />
      </PageWithCenteredContent>
    );
  }

  if (classificationOfError === "not-found") {
    return (
      <PageWithCenteredContent>
        <StateOfMissingEntity
          namesOfEntity={definitionOfEntity.names}
          returnToParent={returnToParent}
        />
      </PageWithCenteredContent>
    );
  }

  return (
    <PageWithCenteredContent>
      <StateOfUnexpectedError error={error} returnToParent={returnToParent} />
    </PageWithCenteredContent>
  );
};

export { ErrorComponentOfEntity };
export type { PropsOfErrorComponentOfEntity };
