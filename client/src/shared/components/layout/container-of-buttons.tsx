import type { PropsWithChildren } from "react";

import { cn } from "cn";

interface PropsOfContainerOfButtons extends PropsWithChildren {
  className?: string;
}

const ContainerOfButtons = ({ children, className }: PropsOfContainerOfButtons) => (
  <div className={cn("flex grow flex-wrap gap-1 *:grow *:basis-39 @md/page:grow-0", className)}>
    {children}
  </div>
);

export { ContainerOfButtons };
export type { PropsOfContainerOfButtons };
