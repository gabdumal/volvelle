import { IconFolderPlus } from "@tabler/icons-react";

import { EmptyState } from "@/shared/components/feedback/empty-state";

interface PropsOfEmptyStateForCollection {
  description?: string;
  nameOfEntity: string;
}

const EmptyStateForCollection = ({ description, nameOfEntity }: PropsOfEmptyStateForCollection) => (
  <EmptyState
    description={description}
    icon={<IconFolderPlus />}
    title={`Create your first ${nameOfEntity}`}
  />
);

export { EmptyStateForCollection };
export type { PropsOfEmptyStateForCollection };
