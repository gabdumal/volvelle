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

interface PropsOfResultsEmpty {
  entityDescription: string;
  entityNameInSingular: PropsOfNewEntityButton["entityNameInSingular"];
  propsOfButton: Omit<PropsOfNewEntityButton, "entityNameInSingular">;
}

const ResultsEmpty = ({
  entityDescription,
  entityNameInSingular,
  propsOfButton,
}: PropsOfResultsEmpty) => (
  <Empty className="border border-dashed">
    <EmptyHeader>
      <EmptyMedia className="bg-primary/10 text-primary" variant="icon">
        <IconFolderPlus />
      </EmptyMedia>
      <EmptyTitle>Create your first {entityNameInSingular}</EmptyTitle>
      <EmptyDescription>{entityDescription}</EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <NewEntityButton
        entityNameInSingular={entityNameInSingular}
        size="sm"
        {...propsOfButton}
      />
    </EmptyContent>
  </Empty>
);

export type { PropsOfResultsEmpty };
export { ResultsEmpty };
