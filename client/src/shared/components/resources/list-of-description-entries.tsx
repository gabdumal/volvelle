import type { PropsWithChildren, ReactNode } from "react";

import { cn } from "cn";

interface PropsOfListOfDescriptionEntries extends PropsWithChildren {
  className?: string;
}

interface PropsOfEntryOfDescriptionList extends PropsWithChildren {
  className?: string;
  orientation?: "horizontal" | "vertical";
  term: ReactNode;
  valueClassName?: string;
}

const ListOfDescriptionEntries = ({ children, className }: PropsOfListOfDescriptionEntries) => (
  <dl className={cn("grid min-w-0 gap-x-6 gap-y-3", className)}>{children}</dl>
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
    <dd className={cn("flex min-w-0 flex-col justify-end text-sm", valueClassName)}>{children}</dd>
  </div>
);

export { ListOfDescriptionEntries, EntryOfDescriptionList };
export type { PropsOfListOfDescriptionEntries, PropsOfEntryOfDescriptionList };
