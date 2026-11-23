import type { DefinitionOfEntity } from "@/entities/definition-of-entity";

import { EmptyForNotLoadedResultsInList } from "@/shared/components/lists/empty-for-not-loaded-results-in-list";
import { useRetryOfEntityRoute } from "@/shared/hooks/use-retry-of-entity-route";

interface PropsOfErrorOfEntityList {
  definition: DefinitionOfEntity;
}

const ErrorOfEntityList = ({ definition }: PropsOfErrorOfEntityList) => {
  const onRetry = useRetryOfEntityRoute(definition);

  return <EmptyForNotLoadedResultsInList definition={definition} onRetry={onRetry} />;
};

export { ErrorOfEntityList };
export type { PropsOfErrorOfEntityList };
