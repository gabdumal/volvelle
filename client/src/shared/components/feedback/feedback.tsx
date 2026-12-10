import type { PropsWithChildren, ReactNode } from "react";

import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";

import type { HeadingLevelOfSection } from "@/shared/components/layout/section";
import type { ContextOfErrorReport } from "@/shared/diagnostics/report-error";

import { ErrorDetails } from "@/shared/components/feedback/error-details";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { useReportError } from "@/shared/diagnostics/use-report-error";

const DEFAULT_CONTEXT_OF_ERROR_REPORT = { boundary: "feedback", component: "Feedback" } as const;

const variantsOfFeedback = cva("", {
  defaultVariants: {
    border: "none",
    tone: "muted",
  },
  variants: {
    border: {
      dashed: "border border-dashed",
      none: "border-0",
      simple: "border",
    },
    tone: {
      destructive: "border-destructive/30 bg-destructive/5",
      muted: "border-border bg-muted/30",
      primary: "border-primary/30 bg-primary/5",
      warning: "border-amber-500/30 bg-amber-500/5",
    },
  },
});

const variantsOfFeedbackIcon = cva("", {
  defaultVariants: {
    tone: "muted",
  },
  variants: {
    tone: {
      destructive: "bg-destructive/10 text-destructive",
      muted: "bg-muted text-muted-foreground",
      primary: "bg-primary/10 text-primary",
      warning: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    },
  },
});

const variantsOfFeedbackTitle = cva("", {
  defaultVariants: {
    tone: "muted",
  },
  variants: {
    tone: {
      destructive: "text-destructive",
      muted: "text-foreground",
      primary: "text-primary",
      warning: "text-foreground",
    },
  },
});

const variantsOfFeedbackDescription = cva("", {
  defaultVariants: {
    tone: "muted",
  },
  variants: {
    tone: {
      destructive: "text-destructive/90",
      muted: "text-muted-foreground",
      primary: "text-muted-foreground",
      warning: "text-muted-foreground",
    },
  },
});

interface PropsOfFeedback extends PropsWithChildren, VariantProps<typeof variantsOfFeedback> {
  announcement?: "assertive" | "none";
  className?: string;
  contextOfErrorReport?: ContextOfErrorReport;
  description?: ReactNode;
  error?: unknown;
  headingLevel?: HeadingLevelOfSection;
  icon?: ReactNode;
  title: ReactNode;
}

const Feedback = ({
  announcement,
  border,
  children,
  className,
  contextOfErrorReport = DEFAULT_CONTEXT_OF_ERROR_REPORT,
  description,
  error,
  headingLevel = "h2",
  icon,
  title,
  tone = "muted",
}: PropsOfFeedback) => {
  useReportError(error, contextOfErrorReport);

  const shouldAnnounceAssertively = announcement ?? tone === "destructive";
  const hasError = typeof error !== "undefined" && error !== null;
  const hasContent = hasError || (typeof children !== "undefined" && children !== null);

  return (
    <Empty className={cn(variantsOfFeedback({ border, tone }), className)}>
      {shouldAnnounceAssertively ? (
        <span aria-atomic="true" className="sr-only" role="alert">
          {title}. {description}
        </span>
      ) : null}

      <EmptyHeader>
        {typeof icon === "undefined" ? null : (
          <EmptyMedia
            aria-hidden="true"
            className={variantsOfFeedbackIcon({ tone })}
            variant="icon"
          >
            {icon}
          </EmptyMedia>
        )}

        <EmptyTitle className={variantsOfFeedbackTitle({ tone })} level={headingLevel}>
          {title}
        </EmptyTitle>

        {typeof description === "undefined" ? null : (
          <EmptyDescription className={variantsOfFeedbackDescription({ tone })}>
            {description}
          </EmptyDescription>
        )}
      </EmptyHeader>

      {hasContent ? (
        <EmptyContent>
          {hasError ? <ErrorDetails error={error} /> : null}
          {children}
        </EmptyContent>
      ) : null}
    </Empty>
  );
};

export { Feedback };
export type { PropsOfFeedback };
