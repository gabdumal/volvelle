import { IconAlertCircle, IconRefresh } from "@tabler/icons-react";
import { useTransition } from "react";

import { EmptyDanger } from "@/shared/components/feedback/empty-danger";
import { ButtonsContainer } from "@/shared/components/layout/buttons-container";
import { Button } from "@/shared/components/ui/button";

interface PropsOfEmptyForDataIsNotLoaded {
  description: string;
  onRetry: () => Promise<void>;
  title: string;
}

const EmptyForDataIsNotLoaded = ({
  description,
  onRetry,
  title,
}: PropsOfEmptyForDataIsNotLoaded) => {
  const [isPending, startTransition] = useTransition();

  const handleRetry = (): void => {
    startTransition(async () => {
      await onRetry();
    });
  };

  return (
    <EmptyDanger description={description} icon={<IconAlertCircle />} title={title}>
      <ButtonsContainer>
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
      </ButtonsContainer>
    </EmptyDanger>
  );
};

export { EmptyForDataIsNotLoaded };
export type { PropsOfEmptyForDataIsNotLoaded };
