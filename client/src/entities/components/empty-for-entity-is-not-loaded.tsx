import type { DefinitionOfEntity } from "@entities/definition-of-entity";
import type { EntityKey } from "@entities/entity-key";

import { EmptyForDataIsNotLoaded } from "@shared/components/feedback/empty-for-data-is-not-loaded";
import { Button } from "@shared/components/ui/button";
import { capitalizeFirst } from "@shared/lib/strings";
import { IconRefresh } from "@tabler/icons-react";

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
    description={`It was not possible to load your ${definition.names.singular}. Check the application status and try again.`}
    title={`${capitalizeFirst(definition.names.singular)} could not be loaded`}
  />
);

export { EmptyForEntityIsNotLoaded };
