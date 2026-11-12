import { IconSearch } from "@tabler/icons-react";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

interface PropsOfNotFoundResultsInList {
  itemNameInPlural: string;
  searchQuery: string;
}

const NotFoundResultsInList = ({
  itemNameInPlural,
  searchQuery,
}: PropsOfNotFoundResultsInList) => (
  <Empty className="border border-dashed">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <IconSearch />
      </EmptyMedia>
      <EmptyTitle>No matching {itemNameInPlural}</EmptyTitle>
      <EmptyDescription>
        No {itemNameInPlural} match “{searchQuery}”. Try a different search.
      </EmptyDescription>
    </EmptyHeader>
  </Empty>
);

export type { PropsOfNotFoundResultsInList };
export { NotFoundResultsInList };
