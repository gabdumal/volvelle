import type { QueryKey } from "@tanstack/react-query";

import type { PropsOfReturnToParentAction } from "@/shared/components/feedback/states/return-to-parent-action";
import type {
  IdOfRouteOfApplication,
  OptionsOfRouteQuery,
} from "@/shared/router/loading-of-resource";

import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfMissingEntity } from "@/shared/components/feedback/states/state-of-missing-entity";
import { StateOfUnexpectedError } from "@/shared/components/feedback/states/state-of-unexpected-error";
import { Page } from "@/shared/components/layout/page";
import { useRetryOfRouteOfEntity } from "@/shared/hooks/use-retry-of-route-of-entity";
import { type DefinitionOfEntity, classifyErrorOfEntityLoad } from "@/shared/lib/entity";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfPageForEntityLoadError<TData, TQueryKey extends QueryKey> {
  definitionOfEntity: DefinitionOfEntity;
  error: unknown;
  idOfRoute: IdOfRouteOfApplication;
  nameOfEntity: string;
  optionsOfQuery: OptionsOfRouteQuery<TData, TQueryKey>;
  returnToParent: PropsOfReturnToParentAction;
}

const PageForEntityLoadError = <TData, TQueryKey extends QueryKey>({
  definitionOfEntity,
  error,
  idOfRoute,
  nameOfEntity,
  optionsOfQuery,
  returnToParent,
}: PropsOfPageForEntityLoadError<TData, TQueryKey>) => {
  const onRetry = useRetryOfRouteOfEntity({
    definitionOfEntity,
    idOfRoute,
    optionsOfQuery,
  });
  const classificationOfError = classifyErrorOfEntityLoad(definitionOfEntity, error);
  const content = (() => {
    switch (classificationOfError) {
      case "load-error": {
        return (
          <StateOfDataLoadingError
            description={`It was not possible to load your ${nameOfEntity}. Check the application status and try again.`}
            error={error}
            onRetry={onRetry}
            returnToParent={returnToParent}
            title={`${capitalizeFirst(nameOfEntity)} could not be loaded`}
          />
        );
      }
      case "not-found": {
        return (
          <StateOfMissingEntity
            namesOfEntity={definitionOfEntity.names}
            returnToParent={returnToParent}
          />
        );
      }
      case "unexpected": {
        return <StateOfUnexpectedError error={error} returnToParent={returnToParent} />;
      }
      default: {
        const unhandledClassificationOfError: never = classificationOfError;
        throw new Error("Unsupported entity load error classification.", {
          cause: unhandledClassificationOfError,
        });
      }
    }
  })();

  return <Page contentLayout="centered">{content}</Page>;
};

export { PageForEntityLoadError };
export type { PropsOfPageForEntityLoadError };
