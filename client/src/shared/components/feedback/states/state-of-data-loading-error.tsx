import { IconAlertCircle, IconRefresh } from "@tabler/icons-react";
import { useState, useTransition } from "react";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ErrorDetails } from "@/shared/components/feedback/error-details";
import {
  type PropsOfReturnToParentAction,
  ReturnToParentAction,
} from "@/shared/components/feedback/states/return-to-parent-action";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Button } from "@/shared/components/ui/button";
import { useReportError } from "@/shared/diagnostics/use-report-error";

const ERROR_REPORT_CONTEXT = {
  boundary: "feedback",
  component: "StateOfDataLoadingError",
} as const;

interface PropsOfStateOfDataLoadingError {
  description: string;
  error: unknown;
  headingLevel?: HeadingLevelOfSection;
  onRetry: () => Promise<void>;
  returnToParent?: PropsOfReturnToParentAction;
  title: string;
}

const StateOfDataLoadingError = ({
  description,
  error,
  headingLevel = "h2",
  onRetry,
  returnToParent,
  title,
}: PropsOfStateOfDataLoadingError) => {
  const [isPending, startTransition] = useTransition();
  const [retryFailure, setRetryFailure] = useState<{
    error: unknown;
    sourceError: unknown;
  } | null>(null);
  const retryFailureIsCurrent = retryFailure !== null && Object.is(retryFailure.sourceError, error);
  const errorToDisplay = retryFailureIsCurrent ? retryFailure.error : error;
  const hasRetryFailed = retryFailureIsCurrent;
  useReportError(errorToDisplay, ERROR_REPORT_CONTEXT);

  const descriptionOfError = hasRetryFailed
    ? `${description} The retry failed; this content is still unavailable.`
    : description;
  const announcementOfError = isPending
    ? `${title}. Retrying now.`
    : `${title}. ${descriptionOfError}`;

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

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
        {announcementOfError}
      </span>
      <EmptyState
        appearance="plain"
        description={descriptionOfError}
        headingLevel={headingLevel}
        icon={<IconAlertCircle />}
        title={title}
        tone="danger"
      >
        <ErrorDetails error={errorToDisplay} />
        <ContainerOfButtons>
          {returnToParent ? <ReturnToParentAction {...returnToParent} /> : null}
          <Button disabled={isPending} onClick={handleRetry} size="sm" variant="outline">
            <IconRefresh aria-hidden="true" className={isPending ? "animate-spin" : ""} />
            {isPending ? "Retrying…" : "Try again"}
          </Button>
        </ContainerOfButtons>
      </EmptyState>
    </div>
  );
};

export { StateOfDataLoadingError };
export type { PropsOfStateOfDataLoadingError };
