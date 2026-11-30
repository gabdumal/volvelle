import type { PropsWithChildren } from "react";

import { cn } from "cn";

interface PropsOfFrameOfDataTable extends PropsWithChildren {
  className?: string;
}

const FrameOfDataTable = ({ children, className }: PropsOfFrameOfDataTable) => (
  <div className={cn("w-full max-w-full min-w-0 overflow-hidden rounded-2xl border", className)}>
    {children}
  </div>
);

export { FrameOfDataTable };
