import { IconAlertTriangle } from "@tabler/icons-react";

import { Feedback } from "@/shared/components/feedback/feedback";
import {
  type PropsOfReturnToParentAction,
  ReturnToParentAction,
} from "@/shared/components/feedback/states/return-to-parent-action";
import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";

const ERROR_REPORT_CONTEXT = {
  boundary: "route",
  component: "StateOfUnexpectedError",
} as const;

interface PropsOfStateOfUnexpectedError {
  error: unknown;
  returnToParent: PropsOfReturnToParentAction;
}

const StateOfUnexpectedError = ({ error, returnToParent }: PropsOfStateOfUnexpectedError) => (
  <div className="flex min-w-0 flex-col gap-3">
    <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
      Something went wrong. An unexpected error prevented this content from being displayed.
    </span>

    <Feedback
      assertive={false}
      border="simple"
      contextOfErrorReport={ERROR_REPORT_CONTEXT}
      description="An unexpected error prevented this content from being displayed."
      error={error}
      headingLevel="h2"
      icon={<IconAlertTriangle aria-hidden="true" />}
      title="Something went wrong"
      tone="destructive"
    >
      <ContainerOfPills>
        <ReturnToParentAction {...returnToParent} />
      </ContainerOfPills>
    </Feedback>
  </div>
);

export { StateOfUnexpectedError };
export type { PropsOfStateOfUnexpectedError };
