import { EmptyForEntityIsNotLoaded } from "@entities/components/empty-for-entity-is-not-loaded";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";

const PROJECT_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROJECT];

interface PropsOfEmptyForProjectIsNotLoaded {
  onRetry: () => void;
}

const EmptyForProjectIsNotLoaded = ({ onRetry }: PropsOfEmptyForProjectIsNotLoaded) => (
  <div>
    <EmptyForEntityIsNotLoaded definition={PROJECT_DEFINITION} onRetry={onRetry} />
  </div>
);

export { EmptyForProjectIsNotLoaded };
export type { PropsOfEmptyForProjectIsNotLoaded };
