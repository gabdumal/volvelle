import { IconSearch } from "@tabler/icons-react";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

interface PropsOfResultsNotFound {
  entityNameInPlural: string;
  searchQuery: string;
}

const ResultsNotFound = ({
  entityNameInPlural,
  searchQuery,
}: PropsOfResultsNotFound) => (
  <Empty className="border border-dashed">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <IconSearch />
      </EmptyMedia>
      <EmptyTitle>No matching {entityNameInPlural}</EmptyTitle>
      <EmptyDescription>
        No {entityNameInPlural} match “{searchQuery}”. Try a different search.
      </EmptyDescription>
    </EmptyHeader>
  </Empty>
);

export type { PropsOfResultsNotFound };
export { ResultsNotFound };
