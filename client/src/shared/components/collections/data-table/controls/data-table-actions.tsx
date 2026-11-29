import type { ReactNode } from "react";

import { cn } from "cn";

interface PropsOfDataTableActions {
  children: ReactNode;
  className?: string;
}

const DataTableActions = ({ children, className }: PropsOfDataTableActions) => (
  <div className={cn("flex flex-wrap items-center gap-2", className)}>{children}</div>
);

export { DataTableActions };
export type { PropsOfDataTableActions };
