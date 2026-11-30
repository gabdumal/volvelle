import type { PropsWithChildren, ReactNode } from "react";

import { cn } from "cn";

interface PropsOfDescriptionList extends PropsWithChildren {
  className?: string;
}

interface PropsOfDescriptionListItem extends PropsWithChildren {
  className?: string;
  term: ReactNode;
  valueClassName?: string;
}

const DescriptionList = ({ children, className }: PropsOfDescriptionList) => (
  <dl className={cn("grid min-w-0 gap-3", className)}>{children}</dl>
);

const DescriptionListItem = ({
  children,
  className,
  term,
  valueClassName,
}: PropsOfDescriptionListItem) => (
  <div className={cn("grid min-w-0 gap-1 @md/page:grid-cols-[1fr_3fr] @md/page:gap-3", className)}>
    <dt className="font-medium">{term}</dt>
    <dd className={cn("min-w-0 text-sm", valueClassName)}>{children}</dd>
  </div>
);

export { DescriptionList, DescriptionListItem };
export type { PropsOfDescriptionList, PropsOfDescriptionListItem };
