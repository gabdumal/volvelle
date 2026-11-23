import { EmptyForEntityIsNotLoaded } from "@/entities/components/empty-for-entity-is-not-loaded";
import { DEFINITION_OF_PROTOTYPE } from "@/entities/entity-registry";

interface PropsOfEmptyForPrototypeIsNotLoaded {
  onRetry: () => Promise<void>;
}

const EmptyForPrototypeIsNotLoaded = ({ onRetry }: PropsOfEmptyForPrototypeIsNotLoaded) => (
  <div>
    <EmptyForEntityIsNotLoaded definition={DEFINITION_OF_PROTOTYPE} onRetry={onRetry} />
  </div>
);

export { EmptyForPrototypeIsNotLoaded };
export type { PropsOfEmptyForPrototypeIsNotLoaded };
