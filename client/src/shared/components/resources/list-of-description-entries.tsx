import type { PropsWithChildren, ReactNode } from "react";

import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";

const variantsOfListOfDescriptionEntries = cva("grid min-w-0 gap-x-6 gap-y-3", {
  defaultVariants: {
    size: "default",
  },
  variants: {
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
  valueClassName?: string;
}

const ListOfDescriptionEntries = ({
  children,
  className,
  size,
}: PropsOfListOfDescriptionEntries) => (
  <dl className={cn(variantsOfListOfDescriptionEntries({ size }), className)}>{children}</dl>
);

const EntryOfDescriptionList = ({
  children,
  className,
  orientation = "horizontal",
  term,
  valueClassName,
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
    <dt className="font-medium">{term}</dt>
    <dd className={cn("flex min-w-0 flex-col justify-end", valueClassName)}>{children}</dd>
  </div>
);

export { ListOfDescriptionEntries, EntryOfDescriptionList };
export type { PropsOfListOfDescriptionEntries, PropsOfEntryOfDescriptionList };
