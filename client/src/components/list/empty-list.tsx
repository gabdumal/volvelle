import { IconFolderPlus } from "@tabler/icons-react";

import {
  NewEntityButton,
  type PropsOfNewEntityButton,
} from "@/components/entity/new-entity-button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

interface PropsOfEmptyList extends Pick<
  PropsOfNewEntityButton,
  "nameOfEntityInSingular"
> {
  entityDescription: string;
  propsOfButton?: Omit<PropsOfNewEntityButton, "nameOfEntityInSingular">;
}

const EmptyList = ({
  entityDescription,
  nameOfEntityInSingular,
  propsOfButton,
}: PropsOfEmptyList) => (
  <Empty className="border border-dashed">
    <EmptyHeader>
      <EmptyMedia className="bg-primary/10 text-primary" variant="icon">
        <IconFolderPlus />
      </EmptyMedia>
      <EmptyTitle>Create your first {nameOfEntityInSingular}</EmptyTitle>
      <EmptyDescription>{entityDescription}</EmptyDescription>
    </EmptyHeader>
    {typeof propsOfButton === "undefined" ? null : (
      <EmptyContent>
        <NewEntityButton
          nameOfEntityInSingular={nameOfEntityInSingular}
          size="sm"
          {...propsOfButton}
        />
      </EmptyContent>
    )}
  </Empty>
);

export type { PropsOfEmptyList };
export { EmptyList };
