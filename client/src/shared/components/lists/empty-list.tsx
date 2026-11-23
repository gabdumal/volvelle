import type { ReactNode } from "react";

import { IconFolderPlus } from "@tabler/icons-react";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

interface PropsOfEmptyList {
  action?: ReactNode;
  definition: DefinitionOfEntity;
  description: string;
}

const EmptyList = ({ action, definition, description }: PropsOfEmptyList) => {
  const nameOfEntityInSingular = getNameOfEntity(definition);

  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyMedia className="bg-primary/10 text-primary" variant="icon">
          <IconFolderPlus />
        </EmptyMedia>
        <EmptyTitle>Create your first {nameOfEntityInSingular}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {typeof action === "undefined" ? null : <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
};

export { EmptyList };
export type { PropsOfEmptyList };
