import { useRouter } from "@tanstack/react-router";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import { toast } from "@/shared/components/ui/toast";
import { getMessageOfError } from "@/shared/lib/errors";

const useRetryOfEntityRoute = (
  definition: DefinitionOfEntity,
): ((retryQuery?: () => void) => void) => {
  const router = useRouter();

  const retry = (retryQuery?: () => void): void => {
    router
      .invalidate()
      .then(retryQuery)
      .catch((error: unknown) => {
        const nameOfEntity = getNameOfEntity(definition);

        toast.add({
          description: getMessageOfError(error, `Please try loading the ${nameOfEntity} again.`),
          title: `Could not reload the ${nameOfEntity}`,
          type: "error",
        });
      });
  };

  return retry;
};

export { useRetryOfEntityRoute };
