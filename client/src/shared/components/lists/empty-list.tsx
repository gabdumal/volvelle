import type { ReactNode } from "react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@shared/components/ui/empty";
import { IconFolderPlus } from "@tabler/icons-react";

interface PropsOfEmptyList {
  action?: ReactNode;
  description: string;
  entityName: string;
}

const EmptyList = ({ action, description, entityName }: PropsOfEmptyList) => (
  <Empty className="border border-dashed">
    <EmptyHeader>
      <EmptyMedia className="bg-primary/10 text-primary" variant="icon">
        <IconFolderPlus />
      </EmptyMedia>
      <EmptyTitle>Create your first {entityName}</EmptyTitle>
      <EmptyDescription>{description}</EmptyDescription>
    </EmptyHeader>
    {typeof action === "undefined" ? null : <EmptyContent>{action}</EmptyContent>}
  </Empty>
);

export { EmptyList };
export type { PropsOfEmptyList };
