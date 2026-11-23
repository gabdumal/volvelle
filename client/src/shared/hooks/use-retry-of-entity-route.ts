import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import { toast } from "@/shared/components/ui/toast";
import { getMessageOfError } from "@/shared/lib/errors";

const useRetryOfEntityRoute = (definition: DefinitionOfEntity): (() => void) => {
  const router = useRouter();
  const queryErrorResetBoundary = useQueryErrorResetBoundary();

  useEffect(() => {
    queryErrorResetBoundary.reset();
  }, [queryErrorResetBoundary]);

  const retry = (): void => {
    router.invalidate().catch((error: unknown) => {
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
