import type { ReactElement } from "react";

import { IconArrowLeft, IconDatabaseX } from "@tabler/icons-react";

import type { EntityKey } from "@/entities/entity-key";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import { Button } from "@/shared/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfEmptyForEntityIsNotFound<TKey extends EntityKey> {
  definition: DefinitionOfEntity<TKey>;
  renderReturn: ReactElement;
}

const EmptyForEntityIsNotFound = <TKey extends EntityKey>({
  definition,
  renderReturn,
}: PropsOfEmptyForEntityIsNotFound<TKey>) => {
  const nameOfEntityInSingular = getNameOfEntity(definition);
  const nameOfEntityInPlural = getNameOfEntity(definition, { grammaticalNumber: "plural" });

  return (
    <Empty className="border border-destructive/20 bg-destructive/5">
      <EmptyHeader>
        <EmptyMedia className="bg-destructive/10 text-destructive" variant="icon">
          <IconDatabaseX />
        </EmptyMedia>
        <EmptyTitle>{capitalizeFirst(nameOfEntityInSingular)} does not exist</EmptyTitle>
        <EmptyDescription>
          This {nameOfEntityInSingular} does not exist or could not be accessed.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button nativeButton={false} render={renderReturn} size="sm" variant="outline">
          <IconArrowLeft />
          Return to {nameOfEntityInPlural}
        </Button>
      </EmptyContent>
    </Empty>
  );
};

export { EmptyForEntityIsNotFound };
