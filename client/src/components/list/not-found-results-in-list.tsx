import { IconSearch } from "@tabler/icons-react";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

interface PropsOfNotFoundResultsInList {
  nameOfItemInPlural: string;
  searchQuery: string;
}

const NotFoundResultsInList = ({
  nameOfItemInPlural,
  searchQuery,
}: PropsOfNotFoundResultsInList) => (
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

export type { PropsOfNotFoundResultsInList };
export { NotFoundResultsInList };
