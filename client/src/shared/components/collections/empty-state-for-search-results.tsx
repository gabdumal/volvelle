import { IconSearch } from "@tabler/icons-react";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { Feedback } from "@/shared/components/feedback/feedback";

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
  <Feedback
    assertive={false}
    border="dashed"
    description={`No ${nameOfEntity} match “${queryOfSearch}”. Try a different search.`}
    headingLevel={headingLevel ?? "h2"}
    icon={<IconSearch />}
    title={`No matching ${nameOfEntity}`}
    tone="muted"
  />
);

export { EmptyStateForSearchResults };
export type { PropsOfEmptyStateForSearchResults };
