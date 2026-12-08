import { IconAlertTriangle } from "@tabler/icons-react";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ErrorDetails } from "@/shared/components/feedback/error-details";
import {
  type PropsOfReturnToParentAction,
  ReturnToParentAction,
} from "@/shared/components/feedback/states/return-to-parent-action";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { useReportError } from "@/shared/diagnostics/use-report-error";

const ERROR_REPORT_CONTEXT = {
  boundary: "route",
  component: "StateOfUnexpectedError",
} as const;

interface PropsOfStateOfUnexpectedError {
  error: unknown;
  returnToParent: PropsOfReturnToParentAction;
}

const StateOfUnexpectedError = ({ error, returnToParent }: PropsOfStateOfUnexpectedError) => {
  useReportError(error, ERROR_REPORT_CONTEXT);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
        Something went wrong. An unexpected error prevented this content from being displayed.
      </span>
      <EmptyState
        appearance="plain"
        description="An unexpected error prevented this content from being displayed."
        icon={<IconAlertTriangle />}
        title="Something went wrong"
        tone="danger"
      >
        <ErrorDetails error={error} />
        <ContainerOfButtons>
          <ReturnToParentAction {...returnToParent} />
        </ContainerOfButtons>
      </EmptyState>
    </div>
  );
};

export { StateOfUnexpectedError };
export type { PropsOfStateOfUnexpectedError };
