import type { PropsWithChildren, ReactNode } from "react";

import { cn } from "cn";

interface PropsOfListOfDescriptions extends PropsWithChildren {
  className?: string;
}

interface PropsOfItemOfListOfDescriptions extends PropsWithChildren {
  className?: string;
  term: ReactNode;
  valueClassName?: string;
}

const ListOfDescriptions = ({ children, className }: PropsOfListOfDescriptions) => (
  <dl className={cn("grid min-w-0 gap-3", className)}>{children}</dl>
);

const ItemOfListOfDescriptions = ({
  children,
  className,
  term,
  valueClassName,
}: PropsOfItemOfListOfDescriptions) => (
  <div className={cn("grid min-w-0 gap-1 @md/page:grid-cols-[1fr_3fr] @md/page:gap-3", className)}>
    <dt className="font-medium">{term}</dt>
    <dd className={cn("min-w-0 text-sm", valueClassName)}>{children}</dd>
  </div>
);

export { ListOfDescriptions, ItemOfListOfDescriptions };
export type { PropsOfListOfDescriptions, PropsOfItemOfListOfDescriptions };
