import type { PropsWithChildren } from "react";

import { cn } from "cn";

interface PropsOfStickyFooterOfDataTable extends PropsWithChildren {
  className?: string;
}

const StickyFooterOfDataTable = ({ children, className }: PropsOfStickyFooterOfDataTable) => (
  <div
    className={cn(
      "sticky bottom-0 z-10 -mx-4 -mb-3 flex flex-wrap items-center justify-between gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur supports-backdrop-filter:bg-background/80",
      className,
    )}
  >
    {children}
  </div>
);

export { StickyFooterOfDataTable };
export type { PropsOfStickyFooterOfDataTable };
