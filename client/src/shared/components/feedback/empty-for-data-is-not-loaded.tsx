import { IconRefresh, IconZoomCancel } from "@tabler/icons-react";
import { useTransition } from "react";

import { Button } from "@/shared/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";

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
    <Empty className="border border-destructive/20 bg-destructive/5">
      <EmptyHeader>
        <EmptyMedia className="bg-destructive/10 text-destructive" variant="icon">
          <IconZoomCancel />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          aria-busy={isPending}
          disabled={isPending}
          onClick={handleRetry}
          size="sm"
          variant="outline"
        >
          <IconRefresh className={isPending ? "animate-spin" : ""} />
          {isPending ? "Loading..." : "Try again"}
        </Button>
      </EmptyContent>
    </Empty>
  );
};

export { EmptyForDataIsNotLoaded };
export type { PropsOfEmptyForDataIsNotLoaded };
