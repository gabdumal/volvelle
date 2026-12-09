import type { ReactNode } from "react";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";

import { ErrorDetails } from "@/shared/components/feedback/error-details";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { useReportError } from "@/shared/diagnostics/use-report-error";

const ERROR_REPORT_CONTEXT = { boundary: "feedback", component: "ErrorAlert" } as const;

interface PropsOfErrorAlert {
  actions?: ReactNode;
  announcement?: "assertive" | "none";
  className?: string;
  description: string;
  error: unknown;
  headingLevel?: HeadingLevelOfSection;
  title: string;
}

const ErrorAlert = ({
  actions,
  announcement = "assertive",
  className,
  description,
  error,
  headingLevel = "h3",
  title,
}: PropsOfErrorAlert) => {
  useReportError(error, ERROR_REPORT_CONTEXT);

  return (
    <Alert className={className} variant="destructive">
      {announcement === "assertive" ? (
        <span aria-atomic="true" className="sr-only" role="alert">
          {title}. {description}
        </span>
      ) : null}

      <AlertTitle level={headingLevel}>{title}</AlertTitle>

      <AlertDescription>{description}</AlertDescription>

      <ErrorDetails error={error} />

      {typeof actions === "undefined" ? null : (
        <AlertAction className="static shrink-0">{actions}</AlertAction>
      )}
    </Alert>
  );
};

export { ErrorAlert };
export type { PropsOfErrorAlert };
