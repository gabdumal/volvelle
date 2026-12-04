import type { PropsWithChildren, ReactNode } from "react";

import { cn } from "cn";

interface PropsOfListOfDescriptions extends PropsWithChildren {
  className?: string;
}

interface PropsOfItemOfListOfDescriptions extends PropsWithChildren {
  className?: string;
  orientation?: "horizontal" | "vertical";
  term: ReactNode;
  valueClassName?: string;
}

const ListOfDescriptions = ({ children, className }: PropsOfListOfDescriptions) => (
  <dl className={cn("grid min-w-0 gap-x-6 gap-y-3", className)}>{children}</dl>
);

const ItemOfListOfDescriptions = ({
  children,
  className,
  orientation = "horizontal",
  term,
  valueClassName,
}: PropsOfItemOfListOfDescriptions) => (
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
    <dd className={cn("min-w-0 text-sm", valueClassName)}>{children}</dd>
  </div>
);

export { ListOfDescriptions, ItemOfListOfDescriptions };
export type { PropsOfListOfDescriptions, PropsOfItemOfListOfDescriptions };
