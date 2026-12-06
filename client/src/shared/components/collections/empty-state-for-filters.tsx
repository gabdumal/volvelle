import { IconFilter } from "@tabler/icons-react";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { EmptyState } from "@/shared/components/feedback/empty-state";

interface PropsOfEmptyStateForFilters {
  headingLevel?: HeadingLevelOfSection;
  nameOfEntity: string;
}

const EmptyStateForFilters = ({ headingLevel, nameOfEntity }: PropsOfEmptyStateForFilters) => (
  <EmptyState
    appearance="dashed"
    description="Try adjusting or clearing the search and filters."
    headingLevel={headingLevel}
    icon={<IconFilter />}
    title={`No ${nameOfEntity} match these filters`}
    tone="neutral"
  />
);

export { EmptyStateForFilters };
export type { PropsOfEmptyStateForFilters };
