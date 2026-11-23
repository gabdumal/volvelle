import { EmptyForEntityIsNotLoaded } from "@/entities/components/empty-for-entity-is-not-loaded";
import { DEFINITION_OF_PROJECT } from "@/entities/entity-registry";

interface PropsOfEmptyForProjectIsNotLoaded {
  onRetry: () => Promise<void>;
}

const EmptyForProjectIsNotLoaded = ({ onRetry }: PropsOfEmptyForProjectIsNotLoaded) => (
  <div>
    <EmptyForEntityIsNotLoaded definition={DEFINITION_OF_PROJECT} onRetry={onRetry} />
  </div>
);

export { EmptyForProjectIsNotLoaded };
export type { PropsOfEmptyForProjectIsNotLoaded };
