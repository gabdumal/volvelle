import type { ReactNode } from "react";

import { cn } from "cn";

interface PropsOfDataTableFilters {
  children: ReactNode;
  className?: string;
}

const DataTableFilters = ({ children, className }: PropsOfDataTableFilters) => (
  <div
    className={cn(
      "grid min-w-0 gap-2 @md/page:flex @md/page:flex-wrap @md/page:items-center",
      className,
    )}
  >
    {children}
  </div>
);

export { DataTableFilters };
export type { PropsOfDataTableFilters };
