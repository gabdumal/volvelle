import { IconSearch } from "@tabler/icons-react";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

interface PropsOfEmptyForNotFoundResultsInList {
  nameOfEntity: string;
  searchQuery: string;
}

const EmptyForNotFoundResultsInList = ({
  nameOfEntity,
  searchQuery,
}: PropsOfEmptyForNotFoundResultsInList) => (
  <Empty className="border border-dashed">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <IconSearch />
      </EmptyMedia>
      <EmptyTitle>No matching {nameOfEntity}</EmptyTitle>
      <EmptyDescription>
        No {nameOfEntity} match “{searchQuery}”. Try a different search.
      </EmptyDescription>
    </EmptyHeader>
  </Empty>
);

export { EmptyForNotFoundResultsInList };
export type { PropsOfEmptyForNotFoundResultsInList };
