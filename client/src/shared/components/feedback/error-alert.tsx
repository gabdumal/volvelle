import type { ReactNode } from "react";

import { ErrorDetails } from "@/shared/components/feedback/error-details";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

interface PropsOfErrorAlert {
  actions?: ReactNode;
  className?: string;
  description: string;
  error: unknown;
  title: string;
}

const ErrorAlert = ({ actions, className, description, error, title }: PropsOfErrorAlert) => (
  <Alert className={className} variant="destructive">
    <AlertTitle>{title}</AlertTitle>
    <AlertDescription className="flex flex-col gap-2">
      {description}
      <ErrorDetails error={error} />
    </AlertDescription>
    {typeof actions === "undefined" ? null : (
      <AlertAction className="static shrink-0">{actions}</AlertAction>
    )}
  </Alert>
);

export { ErrorAlert };
export type { PropsOfErrorAlert };
