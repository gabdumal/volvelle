import { IconFilter } from "@tabler/icons-react";

import { EmptyState } from "@/shared/components/feedback/empty-state";

interface PropsOfEmptyStateForFilters {
  nameOfEntity: string;
}

const EmptyStateForFilters = ({ nameOfEntity }: PropsOfEmptyStateForFilters) => (
  <EmptyState
    appearance="dashed"
    description="Try adjusting or clearing the search and filters."
    icon={<IconFilter />}
    title={`No ${nameOfEntity} match these filters`}
    tone="neutral"
  />
);

export { EmptyStateForFilters };
export type { PropsOfEmptyStateForFilters };
