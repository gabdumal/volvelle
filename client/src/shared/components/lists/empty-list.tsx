import type { ReactNode } from "react";

import { IconFolderPlus } from "@tabler/icons-react";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfEmptyList {
  action?: ReactNode;
  description?: string;
  nameOfEntity: string;
}

const EmptyList = ({ action, description, nameOfEntity }: PropsOfEmptyList) => (
  <Empty className="border border-dashed">
    <EmptyHeader>
      <EmptyMedia className="bg-primary/10 text-primary" variant="icon">
        <IconFolderPlus />
      </EmptyMedia>
      <EmptyTitle>Create your first {nameOfEntity}</EmptyTitle>
      {typeof description === "string" && description.length > EMPTY ? (
        <EmptyDescription>{description}</EmptyDescription>
      ) : null}
    </EmptyHeader>
    {typeof action === "undefined" ? null : <EmptyContent>{action}</EmptyContent>}
  </Empty>
);

export { EmptyList };
export type { PropsOfEmptyList };
