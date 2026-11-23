import { EmptyForEntityIsNotLoaded } from "@entities/components/empty-for-entity-is-not-loaded";
import { ENTITY_KEY } from "@entities/entity-key";
import { ENTITY_REGISTRY } from "@entities/entity-registry";

const PROTOTYPE_DEFINITION = ENTITY_REGISTRY[ENTITY_KEY.PROTOTYPE];

interface PropsOfEmptyForPrototypeIsNotLoaded {
  onRetry: () => void;
}

const EmptyForPrototypeIsNotLoaded = ({ onRetry }: PropsOfEmptyForPrototypeIsNotLoaded) => (
  <div>
    <EmptyForEntityIsNotLoaded definition={PROTOTYPE_DEFINITION} onRetry={onRetry} />
  </div>
);

export { EmptyForPrototypeIsNotLoaded };
export type { PropsOfEmptyForPrototypeIsNotLoaded };
