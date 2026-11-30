import type { ReactElement } from "react";

import { IconFolderPlus } from "@tabler/icons-react";

import { EmptyState } from "@/shared/components/feedback/empty-state";

interface PropsOfEmptyStateForCollection {
  action?: ReactElement;
  description?: string;
  nameOfEntity: string;
}

const EmptyStateForCollection = ({
  action,
  description,
  nameOfEntity,
}: PropsOfEmptyStateForCollection) => (
  <div>
    <EmptyState
      action={action}
      description={description}
      icon={<IconFolderPlus />}
      title={`Create your first ${nameOfEntity}`}
      variant="dashed"
    />
  </div>
);

export { EmptyStateForCollection };
export type { PropsOfEmptyStateForCollection };
