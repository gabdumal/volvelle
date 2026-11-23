import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import { toast } from "@/shared/components/ui/toast";
import { getMessageOfError } from "@/shared/lib/errors";

type GrammaticalNumberOfEntity = "singular" | "plural";

const useRetryOfEntityRoute = (
  definition: DefinitionOfEntity,
  retryQuery: () => Promise<unknown>,
  grammaticalNumber: GrammaticalNumberOfEntity = "singular",
): (() => Promise<void>) => {
  const router = useRouter();
  const queryErrorResetBoundary = useQueryErrorResetBoundary();

  const retry = async (): Promise<void> => {
    queryErrorResetBoundary.reset();

    await Promise.resolve()
      .then(retryQuery)
      .then(async () => {
        await router.invalidate();
      })
      .then(() => undefined)
      .catch((error: unknown) => {
        const nameOfEntity = getNameOfEntity(definition, { grammaticalNumber });

        toast.add({
          description: getMessageOfError(
            error,
            `Check the application status and try loading ${nameOfEntity} again.`,
          ),
          title: `Could not reload ${nameOfEntity}`,
          type: "error",
        });
      });
  };

  return retry;
};

export { useRetryOfEntityRoute };
