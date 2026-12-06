import { IconSearch } from "@tabler/icons-react";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { EmptyState } from "@/shared/components/feedback/empty-state";

interface PropsOfEmptyStateForSearchResults {
  headingLevel?: HeadingLevelOfSection;
  nameOfEntity: string;
  queryOfSearch: string;
}

const EmptyStateForSearchResults = ({
  headingLevel,
  nameOfEntity,
  queryOfSearch,
}: PropsOfEmptyStateForSearchResults) => (
  <EmptyState
    appearance="dashed"
    description={`No ${nameOfEntity} match “${queryOfSearch}”. Try a different search.`}
    headingLevel={headingLevel}
    icon={<IconSearch />}
    title={`No matching ${nameOfEntity}`}
    tone="neutral"
  />
);

export { EmptyStateForSearchResults };
export type { PropsOfEmptyStateForSearchResults };
