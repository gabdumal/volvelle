import { IconRefresh } from "@tabler/icons-react";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import { EmptyForDataIsNotLoaded } from "@/shared/components/feedback/empty-for-data-is-not-loaded";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfEmptyForNotLoadedResultsInList {
  definition: DefinitionOfEntity;
  onRetry: () => void;
}

const EmptyForNotLoadedResultsInList = ({
  definition,
  onRetry,
}: PropsOfEmptyForNotLoadedResultsInList) => {
  const nameOfEntityInPlural = getNameOfEntity(definition, { grammaticalNumber: "plural" });

  return (
    <EmptyForDataIsNotLoaded
      content={
        <Button onClick={onRetry} size="sm" variant="outline">
          <IconRefresh />
          Try again
        </Button>
      }
      description={`It was not possible to load your ${nameOfEntityInPlural}. Check the application status and try again.`}
      title={`${capitalizeFirst(nameOfEntityInPlural)} could not be loaded`}
    />
  );
};

export { EmptyForNotLoadedResultsInList };
export type { PropsOfEmptyForNotLoadedResultsInList };
