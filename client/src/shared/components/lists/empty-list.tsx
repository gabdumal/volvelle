import type { ReactNode } from "react";

import { IconFolderPlus } from "@tabler/icons-react";

import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

interface PropsOfEmptyList {
  action?: ReactNode;
  nameOfEntity: string;
}

const EmptyList = ({ action, nameOfEntity }: PropsOfEmptyList) => (
  <Empty className="border border-dashed">
    <EmptyHeader>
      <EmptyMedia className="bg-primary/10 text-primary" variant="icon">
        <IconFolderPlus />
      </EmptyMedia>
      <EmptyTitle>Create your first {nameOfEntity}</EmptyTitle>
    </EmptyHeader>
    {typeof action === "undefined" ? null : <EmptyContent>{action}</EmptyContent>}
  </Empty>
);

export { EmptyList };
export type { PropsOfEmptyList };
