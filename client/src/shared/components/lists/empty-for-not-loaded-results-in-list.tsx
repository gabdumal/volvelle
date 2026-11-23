import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import { EmptyForDataIsNotLoaded } from "@/shared/components/feedback/empty-for-data-is-not-loaded";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfEmptyForNotLoadedResultsInList {
  definition: DefinitionOfEntity;
  onRetry: () => Promise<void>;
}

const EmptyForNotLoadedResultsInList = ({
  definition,
  onRetry,
}: PropsOfEmptyForNotLoadedResultsInList) => {
  const nameOfEntityInPlural = getNameOfEntity(definition, { grammaticalNumber: "plural" });

  return (
    <EmptyForDataIsNotLoaded
      description={`It was not possible to load your ${nameOfEntityInPlural}. Check the application status and try again.`}
      onRetry={onRetry}
      title={`${capitalizeFirst(nameOfEntityInPlural)} could not be loaded`}
    />
  );
};

export { EmptyForNotLoadedResultsInList };
export type { PropsOfEmptyForNotLoadedResultsInList };
