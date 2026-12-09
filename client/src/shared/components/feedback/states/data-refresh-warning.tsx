import { IconAlertTriangle, IconRefresh } from "@tabler/icons-react";
import { useState, useTransition } from "react";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { ErrorDetails } from "@/shared/components/feedback/error-details";
import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { useReportError } from "@/shared/diagnostics/use-report-error";

const ERROR_REPORT_CONTEXT = { boundary: "feedback", component: "DataRefreshWarning" } as const;

interface PropsOfDataRefreshWarning {
  description?: string;
  error?: unknown;
  headingLevel?: HeadingLevelOfSection;
  onRetry: () => Promise<void>;
}

const DEFAULT_DESCRIPTION =
  "The latest information could not be loaded. The last successful information remains available and may be out of date.";

const DataRefreshWarning = ({
  description = DEFAULT_DESCRIPTION,
  error,
  headingLevel = "h3",
  onRetry,
}: PropsOfDataRefreshWarning) => {
  const [isPending, startTransition] = useTransition();
  const [retryFailure, setRetryFailure] = useState<{
    error: unknown;
    sourceError: unknown;
  } | null>(null);
  const retryFailureIsCurrent = retryFailure !== null && Object.is(retryFailure.sourceError, error);
  const errorToDisplay = retryFailureIsCurrent ? retryFailure.error : error;
  useReportError(errorToDisplay, ERROR_REPORT_CONTEXT);
  const hasRetryFailed = retryFailureIsCurrent;

  let descriptionOfStatus = description;

  if (isPending) {
    descriptionOfStatus = "Refreshing the latest information.";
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

  return (
    <Alert className="items-center" variant="warning">
      <IconAlertTriangle aria-hidden="true" />

      <div className="min-w-0">
        <AlertTitle level={headingLevel}>Showing previously loaded information</AlertTitle>
        <AlertDescription className="flex flex-col gap-2">
          <span aria-atomic="true" aria-live="polite" role="status">
            {descriptionOfStatus}
          </span>
          {typeof errorToDisplay === "undefined" ? null : <ErrorDetails error={errorToDisplay} />}
        </AlertDescription>
      </div>

      <AlertAction className="static shrink-0">
        <ContainerOfPills>
          <Button disabled={isPending} onClick={handleRetry} size="sm" variant="outline">
            <IconRefresh aria-hidden="true" className={isPending ? "animate-spin" : ""} />
            {isPending ? "Retrying…" : "Retry refresh"}
          </Button>
        </ContainerOfPills>
      </AlertAction>
    </Alert>
  );
};

export { DataRefreshWarning };
export type { PropsOfDataRefreshWarning };
