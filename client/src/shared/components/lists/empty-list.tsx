import type { ReactElement } from "react";

import { IconFolderPlus } from "@tabler/icons-react";

import { EmptyDashed } from "@/shared/components/feedback/empty-dashed";

interface PropsOfEmptyList {
  action?: ReactElement;
  description?: string;
  nameOfEntity: string;
}

const EmptyList = ({ action, description, nameOfEntity }: PropsOfEmptyList) => (
  <EmptyDashed
    action={action}
    description={description}
    icon={<IconFolderPlus />}
    title={`Create your first ${nameOfEntity}`}
  />
);

export { EmptyList };
export type { PropsOfEmptyList };
