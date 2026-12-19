import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import type { PropsOfReturnToParentAction } from "@/shared/components/feedback/states/return-to-parent-action";

import { StateOfDataLoadingError } from "@/shared/components/feedback/states/state-of-data-loading-error";
import { StateOfMissingEntity } from "@/shared/components/feedback/states/state-of-missing-entity";
import { StateOfUnexpectedError } from "@/shared/components/feedback/states/state-of-unexpected-error";
import { Page } from "@/shared/components/layout/page";
import { type DefinitionOfEntity, classifyErrorOfEntityLoad } from "@/shared/lib/entity";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfPageForEntityLoadError {
  definitionOfEntity: DefinitionOfEntity;
  error: unknown;
  nameOfEntity: string;
  returnToParent: PropsOfReturnToParentAction;
}

const PageForEntityLoadError = ({
  definitionOfEntity,
  error,
  nameOfEntity,
  returnToParent,
}: PropsOfPageForEntityLoadError) => {
  const router = useRouter();
  const queryErrorResetBoundary = useQueryErrorResetBoundary();
  const classificationOfError = classifyErrorOfEntityLoad(definitionOfEntity, error);
  const onRetry = async (): Promise<void> => {
    queryErrorResetBoundary.reset();
    await router.invalidate();
  };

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
