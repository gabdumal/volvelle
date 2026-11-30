import type { ReactNode } from "react";

import { cn } from "cn";

interface PropsOfActionsOfDataTable {
  children: ReactNode;
  className?: string;
}

const ActionsOfDataTable = ({ children, className }: PropsOfActionsOfDataTable) => (
  <div className={cn("flex flex-wrap items-center gap-2", className)}>{children}</div>
);

export { ActionsOfDataTable };
export type { PropsOfActionsOfDataTable };
