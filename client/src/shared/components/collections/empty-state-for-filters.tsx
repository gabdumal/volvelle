import { IconFilter } from "@tabler/icons-react";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { Feedback } from "@/shared/components/feedback/feedback";

interface PropsOfEmptyStateForFilters {
  headingLevel?: HeadingLevelOfSection;
  nameOfEntity: string;
}

const EmptyStateForFilters = ({ headingLevel, nameOfEntity }: PropsOfEmptyStateForFilters) => (
  <Feedback
    assertive={false}
    border="dashed"
    description="Try adjusting or clearing the search and filters."
    headingLevel={headingLevel ?? "h2"}
    icon={<IconFilter />}
    title={`No ${nameOfEntity} match these filters`}
    tone="muted"
  />
);

export { EmptyStateForFilters };
export type { PropsOfEmptyStateForFilters };
