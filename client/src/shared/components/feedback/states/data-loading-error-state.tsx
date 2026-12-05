import { IconAlertCircle, IconRefresh } from "@tabler/icons-react";
import { useTransition } from "react";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ErrorDetails } from "@/shared/components/feedback/error-details";
import {
  type PropsOfReturnToParentAction,
  ReturnToParentAction,
} from "@/shared/components/feedback/states/return-to-parent-action";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Button } from "@/shared/components/ui/button";

interface PropsOfDataLoadingErrorState {
  description: string;
  error: unknown;
  onRetry: () => Promise<void>;
  returnToParent?: PropsOfReturnToParentAction;
  title: string;
}

const DataLoadingErrorState = ({
  description,
  error,
  onRetry,
  returnToParent,
  title,
}: PropsOfDataLoadingErrorState) => {
  const [isPending, startTransition] = useTransition();

  const handleRetry = (): void => {
    startTransition(async () => {
      try {
        await onRetry();
      } catch {
        // Keep the loading-error state visible so the user can retry again.
      }
    });
  };

  return (
    <EmptyState
      appearance="plain"
      description={description}
      icon={<IconAlertCircle />}
      title={title}
      tone="danger"
    >
      <ErrorDetails error={error} />
      <ContainerOfButtons>
        {returnToParent ? <ReturnToParentAction {...returnToParent} /> : null}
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

export { DataLoadingErrorState };
export type { PropsOfDataLoadingErrorState };
