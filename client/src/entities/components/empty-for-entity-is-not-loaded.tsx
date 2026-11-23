import { IconRefresh } from "@tabler/icons-react";

import type { EntityKey } from "@/entities/entity-key";

import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import { EmptyForDataIsNotLoaded } from "@/shared/components/feedback/empty-for-data-is-not-loaded";
import { Button } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfEmptyForEntityIsNotLoaded<TKey extends EntityKey> {
  definition: DefinitionOfEntity<TKey>;
  onRetry: () => void;
}

const EmptyForEntityIsNotLoaded = <TKey extends EntityKey>({
  definition,
  onRetry,
}: PropsOfEmptyForEntityIsNotLoaded<TKey>) => (
  <EmptyForDataIsNotLoaded
    content={
      <Button onClick={onRetry} size="sm" variant="outline">
        <IconRefresh />
        Try again
      </Button>
    }
    description={`It was not possible to load your ${getNameOfEntity(definition)}. Check the application status and try again.`}
    title={`${capitalizeFirst(getNameOfEntity(definition))} could not be loaded`}
  />
);

export { EmptyForEntityIsNotLoaded };
