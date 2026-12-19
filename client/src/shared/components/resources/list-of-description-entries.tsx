import type { PropsWithChildren, ReactNode } from "react";

import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";

const variantsOfListOfDescriptionEntries = cva("grid min-w-0 gap-x-6 gap-y-3", {
  compoundVariants: [
    {
      className: "[&>div>dt]:text-xs",
      emphasis: "value",
      size: "sm",
    },
  ],
  defaultVariants: {
    emphasis: "term",
    size: "default",
  },
  variants: {
    emphasis: {
      term: "[&>div>dt]:font-medium",
      value:
        "[&>div>dd]:font-medium [&>div>dt]:text-sm [&>div>dt]:font-normal [&>div>dt]:text-muted-foreground",
    },
    size: {
      default: "[&>div>dd]:text-sm",
      sm: "[&>div>dd]:text-xs [&>div>dt]:text-sm",
    },
  },
});

interface PropsOfListOfDescriptionEntries
  extends PropsWithChildren, VariantProps<typeof variantsOfListOfDescriptionEntries> {
  className?: string;
}

interface PropsOfEntryOfDescriptionList extends PropsWithChildren {
  className?: string;
  orientation?: "horizontal" | "vertical";
  term: ReactNode;
}

const ListOfDescriptionEntries = ({
  children,
  className,
  emphasis,
  size,
}: PropsOfListOfDescriptionEntries) => (
  <dl className={cn(variantsOfListOfDescriptionEntries({ emphasis, size }), className)}>
    {children}
  </dl>
);

const EntryOfDescriptionList = ({
  children,
  className,
  orientation = "horizontal",
  term,
}: PropsOfEntryOfDescriptionList) => (
  <div
    className={cn(
      "min-w-0",
      orientation === "vertical"
        ? "flex flex-col gap-1"
        : "grid gap-1 @md/page:grid-cols-[1fr_3fr] @md/page:gap-3",
      className,
    )}
  >
    <dt>{term}</dt>
    <dd className="wrap-anywhere">{children}</dd>
  </div>
);

export { ListOfDescriptionEntries, EntryOfDescriptionList };
export type { PropsOfListOfDescriptionEntries, PropsOfEntryOfDescriptionList };
