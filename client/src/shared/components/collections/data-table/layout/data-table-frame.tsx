import type { PropsWithChildren } from "react";

import { cn } from "cn";

interface PropsOfDataTableFrame extends PropsWithChildren {
  className?: string;
}

const DataTableFrame = ({ children, className }: PropsOfDataTableFrame) => (
  <div className={cn("w-full max-w-full min-w-0 overflow-hidden rounded-2xl border", className)}>
    {children}
  </div>
);

export { DataTableFrame };
