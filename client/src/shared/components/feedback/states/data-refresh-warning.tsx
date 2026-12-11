import { IconAlertTriangle, IconRefresh } from "@tabler/icons-react";
import { useState, useTransition } from "react";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { Feedback } from "@/shared/components/feedback/feedback";
import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { Button } from "@/shared/components/ui/button";

const ERROR_REPORT_CONTEXT = { boundary: "feedback", component: "DataRefreshWarning" } as const;

interface PropsOfDataRefreshWarning {
  description?: string;
  error?: unknown;
  headingLevel: HeadingLevelOfSection;
  onRetry: () => Promise<void>;
}

const DEFAULT_DESCRIPTION =
  "The latest information could not be loaded. The last successful information remains available and may be out of date.";

const DataRefreshWarning = ({
  description = DEFAULT_DESCRIPTION,
  error,
  headingLevel,
  onRetry,
}: PropsOfDataRefreshWarning) => {
  const [isPending, startTransition] = useTransition();
  const [retryFailure, setRetryFailure] = useState<{
    error: unknown;
    sourceError: unknown;
  } | null>(null);
  const retryFailureIsCurrent = retryFailure !== null && Object.is(retryFailure.sourceError, error);
  const errorToDisplay = retryFailureIsCurrent ? retryFailure.error : error;
  const hasRetryFailed = retryFailureIsCurrent;

  let descriptionOfStatus = description;

  if (isPending) {
    descriptionOfStatus = "Refreshing the latest information…";
  } else if (hasRetryFailed) {
    descriptionOfStatus =
      "The refresh failed again. The previously loaded information is still displayed and may be out of date.";
  }

  const handleRetry = (): void => {
    setRetryFailure(null);
    startTransition(async () => {
      try {
        await onRetry();
      } catch (retryError: unknown) {
        setRetryFailure({ error: retryError, sourceError: error });
      }
    });
  };

  const actions = (
    <ContainerOfPills>
      <Button disabled={isPending} onClick={handleRetry} size="sm" variant="outline">
        <IconRefresh aria-hidden="true" className={isPending ? "animate-spin" : ""} />
        {isPending ? "Retrying…" : "Retry refresh"}
      </Button>
    </ContainerOfPills>
  );

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
        Showing previously loaded information. {descriptionOfStatus}
      </span>

      <Feedback
        assertive={false}
        border="simple"
        contextOfErrorReport={ERROR_REPORT_CONTEXT}
        description={descriptionOfStatus}
        error={errorToDisplay}
        headingLevel={headingLevel}
        icon={<IconAlertTriangle aria-hidden="true" />}
        title="Showing previously loaded information"
        tone="warning"
      >
        {actions}
      </Feedback>
    </div>
  );
};

export { DataRefreshWarning };
export type { PropsOfDataRefreshWarning };
