import { IconSearch } from "@tabler/icons-react";

import { EmptyState } from "@/shared/components/feedback/empty-state";

interface PropsOfEmptyStateForSearchResults {
  nameOfEntity: string;
  queryOfSearch: string;
}

const EmptyStateForSearchResults = ({
  nameOfEntity,
  queryOfSearch,
}: PropsOfEmptyStateForSearchResults) => (
  <EmptyState
    description={
      <>
        No {nameOfEntity} match “{queryOfSearch}”. Try a different search.
      </>
    }
    icon={<IconSearch />}
    title={`No matching ${nameOfEntity}`}
    variant="search"
  />
);

export { EmptyStateForSearchResults };
export type { PropsOfEmptyStateForSearchResults };
