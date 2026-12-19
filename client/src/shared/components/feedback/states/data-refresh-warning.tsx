import { IconAlertTriangle, IconRefresh } from "@tabler/icons-react";
import { cn } from "cn";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { Feedback } from "@/shared/components/feedback/feedback";
import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { ScreenReaderAnnouncement } from "@/shared/components/screen-reader-announcement";
import { Button } from "@/shared/components/ui/button";
import { useRetryWithFailureTracking } from "@/shared/hooks/use-retry-with-failure-tracking";

const ERROR_REPORT_CONTEXT = { boundary: "feedback", component: "DataRefreshWarning" } as const;

interface PropsOfDataRefreshWarning {
  className?: string;
  description?: string;
  error?: unknown;
  headingLevel: HeadingLevelOfSection;
  onRetry: () => void | Promise<void>;
}

const DEFAULT_DESCRIPTION =
  "The latest information could not be loaded. The last successful information remains available and may be out of date.";

const DataRefreshWarning = ({
  className,
  description = DEFAULT_DESCRIPTION,
  error,
  headingLevel,
  onRetry,
}: PropsOfDataRefreshWarning) => {
  const {
    error: errorToDisplay,
    hasFailed: hasRetryFailed,
    isPending,
    retry,
  } = useRetryWithFailureTracking({ error, onRetry });
  const handleRetry = retry;

  let descriptionOfStatus = description;

  if (isPending) {
    descriptionOfStatus = "Refreshing the latest information…";
  } else if (hasRetryFailed) {
    descriptionOfStatus =
      "The refresh failed again. The previously loaded information is still displayed and may be out of date.";
  }

  const actions = (
    <ContainerOfPills>
      <Button disabled={isPending} onClick={handleRetry} size="sm" variant="outline">
        <IconRefresh aria-hidden="true" className={isPending ? "animate-spin" : ""} />
        {isPending ? "Retrying…" : "Retry refresh"}
      </Button>
    </ContainerOfPills>
  );

  return (
    <div className={cn("flex w-full", className)}>
      <ScreenReaderAnnouncement>
        Showing previously loaded information. {descriptionOfStatus}
      </ScreenReaderAnnouncement>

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
