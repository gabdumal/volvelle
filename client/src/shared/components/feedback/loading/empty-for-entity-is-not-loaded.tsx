import { EmptyForDataIsNotLoaded } from "@/shared/components/feedback/loading/empty-for-data-is-not-loaded";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfEmptyForEntityIsNotLoaded {
  nameOfEntity: string;
  onRetry: () => Promise<void>;
}

const EmptyForEntityIsNotLoaded = ({ nameOfEntity, onRetry }: PropsOfEmptyForEntityIsNotLoaded) => (
  <EmptyForDataIsNotLoaded
    description={`It was not possible to load your ${nameOfEntity}. Check the application status and try again.`}
    onRetry={onRetry}
    title={`${capitalizeFirst(nameOfEntity)} could not be loaded`}
  />
);

export { EmptyForEntityIsNotLoaded };
export type { PropsOfEmptyForEntityIsNotLoaded };
