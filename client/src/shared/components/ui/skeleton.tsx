import type { ComponentProps } from "react";

import { cn } from "cn";

const Skeleton = ({ className, ...props }: ComponentProps<"div">) => (
  <div
    className={cn("animate-pulse rounded-2xl bg-muted", className)}
    data-slot="skeleton"
    {...props}
  />
);

export { Skeleton };
