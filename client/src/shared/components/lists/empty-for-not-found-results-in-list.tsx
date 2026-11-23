import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@shared/components/ui/empty";
import { IconSearch } from "@tabler/icons-react";

interface PropsOfEmptyForNotFoundResultsInList {
  nameOfItemInPlural: string;
  searchQuery: string;
}

const EmptyForNotFoundResultsInList = ({
  nameOfItemInPlural,
  searchQuery,
}: PropsOfEmptyForNotFoundResultsInList) => (
  <Empty className="border border-dashed">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <IconSearch />
      </EmptyMedia>
      <EmptyTitle>No matching {nameOfItemInPlural}</EmptyTitle>
      <EmptyDescription>
        No {nameOfItemInPlural} match “{searchQuery}”. Try a different search.
      </EmptyDescription>
    </EmptyHeader>
  </Empty>
);

export { EmptyForNotFoundResultsInList };
export type { PropsOfEmptyForNotFoundResultsInList };
