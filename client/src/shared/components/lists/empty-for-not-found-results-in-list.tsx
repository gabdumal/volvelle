import { IconSearch } from "@tabler/icons-react";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

interface PropsOfEmptyForNotFoundResultsInList {
  definition: DefinitionOfEntity;
  searchQuery: string;
}

const EmptyForNotFoundResultsInList = ({
  definition,
  searchQuery,
}: PropsOfEmptyForNotFoundResultsInList) => {
  const nameOfEntityInPlural = getNameOfEntity(definition, { grammaticalNumber: "plural" });

  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IconSearch />
        </EmptyMedia>
        <EmptyTitle>No matching {nameOfEntityInPlural}</EmptyTitle>
        <EmptyDescription>
          No {nameOfEntityInPlural} match “{searchQuery}”. Try a different search.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
};

export { EmptyForNotFoundResultsInList };
export type { PropsOfEmptyForNotFoundResultsInList };
