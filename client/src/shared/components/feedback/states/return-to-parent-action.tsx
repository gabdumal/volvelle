import { IconArrowLeft } from "@tabler/icons-react";

import { Button, type ButtonProps } from "@/shared/components/ui/button";

interface PropsOfReturnToParentAction {
  nameOfParent: string;
  renderLinkToParent: ButtonProps["render"];
}

const ReturnToParentAction = ({
  nameOfParent,
  renderLinkToParent,
}: PropsOfReturnToParentAction) => (
  <Button nativeButton={false} render={renderLinkToParent} size="sm" variant="outline">
    <IconArrowLeft aria-hidden="true" />
    Return to {nameOfParent}
  </Button>
);

export { ReturnToParentAction };
export type { PropsOfReturnToParentAction };
