import type { ReactNode } from "react";

import { cn } from "cn";

interface PropsOfFiltersOfDataTable {
  children: ReactNode;
  className?: string;
}

const FiltersOfDataTable = ({ children, className }: PropsOfFiltersOfDataTable) => (
  <div className={cn("flex min-w-0 flex-wrap gap-2 *:grow", className)}>{children}</div>
);

export { FiltersOfDataTable };
export type { PropsOfFiltersOfDataTable };
