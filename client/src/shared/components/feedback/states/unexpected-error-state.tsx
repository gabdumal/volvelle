import { IconAlertTriangle } from "@tabler/icons-react";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ErrorDetails } from "@/shared/components/feedback/error-details";
import {
  type PropsOfReturnToParentAction,
  ReturnToParentAction,
} from "@/shared/components/feedback/states/return-to-parent-action";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";

interface PropsOfUnexpectedErrorState {
  error: unknown;
  returnToParent: PropsOfReturnToParentAction;
}

const UnexpectedErrorState = ({ error, returnToParent }: PropsOfUnexpectedErrorState) => (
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
);

export { UnexpectedErrorState };
export type { PropsOfUnexpectedErrorState };
