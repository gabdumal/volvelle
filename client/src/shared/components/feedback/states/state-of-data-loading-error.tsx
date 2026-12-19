import { IconProgressAlert, IconRefresh } from "@tabler/icons-react";
import { cn } from "cn";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { Feedback } from "@/shared/components/feedback/feedback";
import {
  type PropsOfReturnToParentAction,
  ReturnToParentAction,
} from "@/shared/components/feedback/states/return-to-parent-action";
import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { ScreenReaderAnnouncement } from "@/shared/components/screen-reader-announcement";
import { Button } from "@/shared/components/ui/button";
import { useRetryWithFailureTracking } from "@/shared/hooks/use-retry-with-failure-tracking";

const ERROR_REPORT_CONTEXT = {
  boundary: "feedback",
  component: "StateOfDataLoadingError",
} as const;

interface PropsOfStateOfDataLoadingError {
  className?: string;
  description: string;
  error: unknown;
  headingLevel?: HeadingLevelOfSection;
  onRetry: () => void | Promise<void>;
  returnToParent?: PropsOfReturnToParentAction;
  title: string;
}

const StateOfDataLoadingError = ({
  className,
  description,
  error,
  headingLevel = "h2",
  onRetry,
  returnToParent,
  title,
}: PropsOfStateOfDataLoadingError) => {
  const {
    error: errorToDisplay,
    hasFailed: hasRetryFailed,
    isPending,
    retry,
  } = useRetryWithFailureTracking({ error, onRetry });
  const handleRetry = retry;
  const descriptionOfError = hasRetryFailed
    ? `${description} The retry failed; this content is still unavailable.`
    : description;
  const announcementOfError = isPending
    ? `${title}. Retrying now.`
    : `${title}. ${descriptionOfError}`;

  return (
    <div className={cn("flex w-full", className)}>
      <ScreenReaderAnnouncement>{announcementOfError}</ScreenReaderAnnouncement>

      <Feedback
        assertive={false}
        border="simple"
        contextOfErrorReport={ERROR_REPORT_CONTEXT}
        description={descriptionOfError}
        error={errorToDisplay}
        headingLevel={headingLevel}
        icon={<IconProgressAlert aria-hidden="true" />}
        title={title}
        tone="destructive"
      >
        <ContainerOfPills
          className={cn("justify-center", returnToParent && "w-full")}
          display={returnToParent ? "grow" : "grid"}
        >
          {returnToParent ? <ReturnToParentAction {...returnToParent} /> : null}
          <Button disabled={isPending} onClick={handleRetry} size="sm" variant="outline">
            <IconRefresh aria-hidden="true" className={isPending ? "animate-spin" : ""} />
            {isPending ? "Retrying…" : "Try again"}
          </Button>
        </ContainerOfPills>
      </Feedback>
    </div>
  );
};

export { StateOfDataLoadingError };
export type { PropsOfStateOfDataLoadingError };
