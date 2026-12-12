import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";
import { type ComponentProps, type PropsWithChildren, type ReactNode, useMemo } from "react";

import { Label } from "@/shared/components/ui/label";
import { Separator } from "@/shared/components/ui/separator";
import { EMPTY } from "@/shared/lib/utils";

const COUNT_OF_ONE_ERROR = 1;

const hasRenderableContent = (content: ReactNode): boolean => {
  if (content === null) {
    return false;
  }

  if (typeof content === "undefined") {
    return false;
  }

  if (content === false) {
    return false;
  }

  if (content === "") {
    return false;
  }

  return true;
};

const FieldSet = ({ className, ...props }: ComponentProps<"fieldset">) => (
  <fieldset
    className={cn(
      "flex flex-col gap-6 has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3",
      className,
    )}
    data-slot="field-set"
    {...props}
  />
);

const FieldLegend = ({
  className,
  variant = "legend",
  ...props
}: ComponentProps<"legend"> & { variant?: "label" | "legend" }) => (
  <legend
    className={cn(
      "mb-3 font-medium data-[variant=label]:text-sm data-[variant=legend]:text-base",
      className,
    )}
    data-slot="field-legend"
    data-variant={variant}
    {...props}
  />
);

const FieldGroup = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    className={cn(
      "group/field-group @container/field-group flex w-full flex-col gap-7 data-[slot=checkbox-group]:gap-3 *:data-[slot=field-group]:gap-4",
      className,
    )}
    data-slot="field-group"
    {...props}
  />
);

const fieldVariants = cva("group/field flex w-full gap-3 data-[invalid=true]:text-destructive", {
  defaultVariants: {
    orientation: "vertical",
  },
  variants: {
    orientation: {
      horizontal:
        "flex-row items-center has-[>[data-slot=field-content]]:items-start *:data-[slot=field-label]:flex-auto has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
      responsive:
        "flex-col *:w-full @md/field-group:flex-row @md/field-group:items-center @md/field-group:*:w-auto @md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:*:data-[slot=field-label]:flex-auto [&>.sr-only]:w-auto @md/field-group:has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
      vertical: "flex-col *:w-full [&>.sr-only]:w-auto",
    },
  },
});

const Field = ({
  className,
  orientation = "vertical",
  ...props
}: ComponentProps<"div"> & VariantProps<typeof fieldVariants>) => (
  <div
    className={cn(fieldVariants({ orientation }), className)}
    data-orientation={orientation}
    data-slot="field"
    role="group"
    {...props}
  />
);

const FieldContent = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    className={cn("group/field-content flex flex-1 flex-col gap-1 leading-snug", className)}
    data-slot="field-content"
    {...props}
  />
);

const FieldLabel = ({ className, ...props }: ComponentProps<typeof Label>) => (
  <Label
    className={cn(
      "group/field-label peer/field-label flex w-fit gap-2 leading-snug group-data-[disabled=true]/field:opacity-50 has-data-checked:bg-input/30 has-[>[data-slot=field]]:rounded-2xl has-[>[data-slot=field]]:border has-[>[data-slot=field]]:not-has-[:disabled,[data-disabled]]:hover:bg-input/40 has-[>[data-slot=field]]:has-[:focus-visible]:border-ring has-[>[data-slot=field]]:has-[:focus-visible]:ring-3 has-[>[data-slot=field]]:has-[:focus-visible]:ring-ring/50 *:data-[slot=field]:p-4",
      "has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col",
      className,
    )}
    data-slot="field-label"
    {...props}
  />
);

const FieldTitle = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    className={cn(
      "flex w-fit items-center gap-2 text-sm font-medium group-data-[disabled=true]/field:opacity-50",
      className,
    )}
    data-slot="field-label"
    {...props}
  />
);

const FieldDescription = ({ className, ...props }: ComponentProps<"p">) => (
  <p
    className={cn(
      "text-left text-sm leading-normal font-normal text-muted-foreground group-has-data-horizontal/field:text-balance [[data-variant=legend]+&]:-mt-1.5",
      "last:mt-0 nth-last-2:-mt-1",
      "[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary",
      className,
    )}
    data-slot="field-description"
    {...props}
  />
);

const FieldSeparator = ({
  children,
  className,
  ...props
}: ComponentProps<"div"> & PropsWithChildren) => {
  const childrenAreRenderable = hasRenderableContent(children);

  return (
    <div
      className={cn(
        "relative -my-2 h-5 text-sm group-data-[variant=outline]/field-group:-mb-2",
        className,
      )}
      data-content={childrenAreRenderable}
      data-slot="field-separator"
      {...props}
    >
      <Separator className="absolute inset-0 top-1/2" />
      {childrenAreRenderable ? (
        <span
          className="relative mx-auto block w-fit bg-background px-2 text-muted-foreground"
          data-slot="field-separator-content"
        >
          {children}
        </span>
      ) : null}
    </div>
  );
};

const FieldError = ({
  children,
  className,
  errors,
  ...props
}: ComponentProps<"div"> & {
  errors?: { message?: string }[];
}) => {
  const content = useMemo((): ReactNode => {
    if (hasRenderableContent(children)) {
      return children;
    }

    if (typeof errors === "undefined") {
      return null;
    }

    const messages = errors.flatMap((error) => {
      if (typeof error.message !== "string") {
        return [];
      }

      return [error.message];
    });
    const uniqueMessages = [...new Set(messages)];

    if (uniqueMessages.length === COUNT_OF_ONE_ERROR) {
      const [singleMessage] = uniqueMessages;
      return singleMessage;
    }

    if (uniqueMessages.length === EMPTY) {
      return null;
    }

    return (
      <ul className="ml-4 flex list-disc flex-col gap-1">
        {uniqueMessages.map((message) => (
          <li key={message}>{message}</li>
        ))}
      </ul>
    );
  }, [children, errors]);

  if (!hasRenderableContent(content)) {
    return null;
  }

  return (
    <div
      className={cn("text-sm font-normal text-destructive", className)}
      data-slot="field-error"
      role="alert"
      {...props}
    >
      {content}
    </div>
  );
};

export {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldTitle,
};
