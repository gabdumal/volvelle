import { IconAlertTriangle } from "@tabler/icons-react";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ErrorDetails } from "@/shared/components/feedback/error-details";

interface PropsOfUnexpectedErrorState {
  error: unknown;
}

const UnexpectedErrorState = ({ error }: PropsOfUnexpectedErrorState) => (
  <EmptyState
    appearance="plain"
    description="An unexpected error prevented this content from being displayed. Try again or return to the previous screen."
    icon={<IconAlertTriangle />}
    title="Something went wrong"
    tone="danger"
  >
    <ErrorDetails error={error} />
  </EmptyState>
);

export { UnexpectedErrorState };
export type { PropsOfUnexpectedErrorState };
