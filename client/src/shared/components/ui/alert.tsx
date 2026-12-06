import type { ComponentProps } from "react";

import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";

const alertVariants = cva(
  "group/alert relative grid w-full gap-0.5 rounded-2xl border px-4 py-3 text-left text-sm has-data-[slot=alert-action]:relative has-data-[slot=alert-action]:pr-18 has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2.5 *:[svg]:row-span-2 *:[svg]:translate-y-0.5 *:[svg]:text-current *:[svg:not([class*='size-'])]:size-4",
  {
    defaultVariants: {
      variant: "default",
    },
    variants: {
      variant: {
        default: "bg-card text-card-foreground",
        destructive:
          "bg-card text-destructive *:data-[slot=alert-description]:text-destructive/90 *:[svg]:text-current",
        warning:
          "border-amber-500/30 bg-amber-500/5 *:[svg]:text-amber-600 dark:*:[svg]:text-amber-400 text-foreground *:data-[slot=alert-description]:text-muted-foreground",
      },
    },
  },
);

const Alert = ({
  className,
  variant,
  ...props
}: ComponentProps<"div"> & VariantProps<typeof alertVariants>) => (
  <div className={cn(alertVariants({ variant }), className)} data-slot="alert" {...props} />
);

type HeadingLevelOfAlertTitle = "h2" | "h3" | "h4" | "h5" | "h6";

interface PropsOfAlertTitle extends ComponentProps<"h3"> {
  level?: HeadingLevelOfAlertTitle;
}

const AlertTitle = ({ className, level = "h3", ...props }: PropsOfAlertTitle) => {
  const Heading = level;

  return (
    <Heading
      className={cn(
        "font-medium group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground",
        className,
      )}
      data-slot="alert-title"
      {...props}
    />
  );
};

const AlertDescription = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    className={cn(
      "text-sm text-balance text-muted-foreground md:text-pretty [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4",
      className,
    )}
    data-slot="alert-description"
    {...props}
  />
);

const AlertAction = ({ className, ...props }: ComponentProps<"div">) => (
  <div className={cn("absolute top-2.5 right-3", className)} data-slot="alert-action" {...props} />
);

export { Alert, AlertAction, AlertDescription, AlertTitle };
