import { EmptyForDataIsNotLoaded } from "@shared/components/feedback/empty-for-data-is-not-loaded";
import { Button } from "@shared/components/ui/button";
import { capitalizeFirst } from "@shared/lib/strings";
import { IconRefresh } from "@tabler/icons-react";

interface PropsOfEmptyForNotLoadedResultsInList {
  nameOfItemInPlural: string;
  onRetry: () => void;
}

const EmptyForNotLoadedResultsInList = ({
  nameOfItemInPlural,
  onRetry,
}: PropsOfEmptyForNotLoadedResultsInList) => (
  <EmptyForDataIsNotLoaded
    content={
      <Button onClick={onRetry} size="sm" variant="outline">
        <IconRefresh />
        Try again
      </Button>
    }
    description={`It was not possible to load your ${nameOfItemInPlural}. Check the application status and try again.`}
    title={`${capitalizeFirst(nameOfItemInPlural)} could not be loaded`}
  />
);

export { EmptyForNotLoadedResultsInList };
export type { PropsOfEmptyForNotLoadedResultsInList };
