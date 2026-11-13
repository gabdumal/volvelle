import type { ReactNode } from "react";

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";

interface PropsOfDestructiveAlert {
  action?: ReactNode;
  description: string;
  title: string;
}

const DestructiveAlert = ({
  action,
  description,
  title,
}: PropsOfDestructiveAlert) => (
  <Alert variant="destructive">
    <AlertTitle>{title}</AlertTitle>
    <AlertDescription>{description}</AlertDescription>
    {typeof action === "undefined" ? null : <AlertAction>{action}</AlertAction>}
  </Alert>
);

export type { PropsOfDestructiveAlert };
export { DestructiveAlert };
