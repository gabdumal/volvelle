import { IconSearch } from "@tabler/icons-react";

import { EmptyState } from "@/shared/components/feedback/empty-state";

interface PropsOfEmptySearchResults {
  nameOfEntity: string;
  searchQuery: string;
}

const EmptySearchResults = ({ nameOfEntity, searchQuery }: PropsOfEmptySearchResults) => (
  <EmptyState
    description={
      <>
        No {nameOfEntity} match “{searchQuery}”. Try a different search.
      </>
    }
    icon={<IconSearch />}
    title={`No matching ${nameOfEntity}`}
    variant="search"
  />
);

export { EmptySearchResults };
export type { PropsOfEmptySearchResults };
