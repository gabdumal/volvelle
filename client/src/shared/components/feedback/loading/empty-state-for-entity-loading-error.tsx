import { EmptyStateForDataLoadingError } from "@/shared/components/feedback/loading/empty-state-for-data-loading-error";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfEmptyStateForEntityLoadingError {
  nameOfEntity: string;
  onRetry: () => Promise<void>;
}

const EmptyStateForEntityLoadingError = ({
  nameOfEntity,
  onRetry,
}: PropsOfEmptyStateForEntityLoadingError) => (
  <EmptyStateForDataLoadingError
    description={`It was not possible to load your ${nameOfEntity}. Check the application status and try again.`}
    onRetry={onRetry}
    title={`${capitalizeFirst(nameOfEntity)} could not be loaded`}
  />
);

export { EmptyStateForEntityLoadingError };
export type { PropsOfEmptyStateForEntityLoadingError };
