import { IconAlertCircle, IconRefresh } from "@tabler/icons-react";
import { useTransition } from "react";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Button } from "@/shared/components/ui/button";

interface PropsOfEmptyStateForDataLoadingError {
  description: string;
  onRetry: () => Promise<void>;
  title: string;
}

const EmptyStateForDataLoadingError = ({
  description,
  onRetry,
  title,
}: PropsOfEmptyStateForDataLoadingError) => {
  const [isPending, startTransition] = useTransition();

  const handleRetry = (): void => {
    startTransition(async () => {
      await onRetry();
    });
  };

  return (
    <EmptyState description={description} icon={<IconAlertCircle />} title={title} variant="danger">
      <ContainerOfButtons>
        <Button
          aria-busy={isPending}
          disabled={isPending}
          onClick={handleRetry}
          size="sm"
          variant="outline"
        >
          <IconRefresh className={isPending ? "animate-spin" : ""} />
          {isPending ? "Loading" : "Try again"}
        </Button>
      </ContainerOfButtons>
    </EmptyState>
  );
};

export { EmptyStateForDataLoadingError };
export type { PropsOfEmptyStateForDataLoadingError };
