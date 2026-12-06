import { IconFolderPlus } from "@tabler/icons-react";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { EmptyState } from "@/shared/components/feedback/empty-state";

interface PropsOfEmptyStateForCollection {
  description?: string;
  headingLevel?: HeadingLevelOfSection;
  nameOfEntity: string;
}

const EmptyStateForCollection = ({
  description,
  headingLevel,
  nameOfEntity,
}: PropsOfEmptyStateForCollection) => (
  <EmptyState
    description={description}
    headingLevel={headingLevel}
    icon={<IconFolderPlus />}
    title={`Create your first ${nameOfEntity}`}
  />
);

export { EmptyStateForCollection };
export type { PropsOfEmptyStateForCollection };
