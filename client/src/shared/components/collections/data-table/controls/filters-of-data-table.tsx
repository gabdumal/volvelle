import type { ReactNode } from "react";

import { cn } from "cn";

interface PropsOfFiltersOfDataTable {
  children: ReactNode;
  className?: string;
}

const FiltersOfDataTable = ({ children, className }: PropsOfFiltersOfDataTable) => (
  <div
    className={cn(
      "grid min-w-0 gap-2 @md/page:flex @md/page:flex-wrap @md/page:items-center",
      className,
    )}
  >
    {children}
  </div>
);

export { FiltersOfDataTable };
export type { PropsOfFiltersOfDataTable };
