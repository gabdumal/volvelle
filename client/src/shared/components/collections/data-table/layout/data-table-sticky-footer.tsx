import type { PropsWithChildren } from "react";

import { cn } from "cn";

interface PropsOfDataTableStickyFooter extends PropsWithChildren {
  className?: string;
}

const DataTableStickyFooter = ({ children, className }: PropsOfDataTableStickyFooter) => (
  <div
    className={cn(
      "sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur supports-backdrop-filter:bg-background/80",
      className,
    )}
  >
    {children}
  </div>
);

export { DataTableStickyFooter };
export type { PropsOfDataTableStickyFooter };
