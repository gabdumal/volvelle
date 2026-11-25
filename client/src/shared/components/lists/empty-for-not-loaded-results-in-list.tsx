import { EmptyForDataIsNotLoaded } from "@/shared/components/feedback/empty-for-data-is-not-loaded";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfEmptyForNotLoadedResultsInList {
  nameOfEntity: string;
  onRetry: () => void;
}

const EmptyForNotLoadedResultsInList = ({
  nameOfEntity,
  onRetry,
}: PropsOfEmptyForNotLoadedResultsInList) => (
  <EmptyForDataIsNotLoaded
    description={`It was not possible to load your ${nameOfEntity}. Check the application status and try again.`}
    onRetry={onRetry}
    title={`${capitalizeFirst(nameOfEntity)} could not be loaded`}
  />
);

export { EmptyForNotLoadedResultsInList };
export type { PropsOfEmptyForNotLoadedResultsInList };
