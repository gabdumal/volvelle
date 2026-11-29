import type { ReactElement } from "react";

import { IconFolderPlus } from "@tabler/icons-react";

import { EmptyDashed } from "@/shared/components/feedback/empty-dashed";

interface PropsOfEmptyCollection {
  action?: ReactElement;
  description?: string;
  nameOfEntity: string;
}

const EmptyCollection = ({ action, description, nameOfEntity }: PropsOfEmptyCollection) => (
  <div>
    <EmptyDashed
      action={action}
      description={description}
      icon={<IconFolderPlus />}
      title={`Create your first ${nameOfEntity}`}
    />
  </div>
);

export { EmptyCollection };
export type { PropsOfEmptyCollection };
