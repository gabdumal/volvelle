import type { PropsWithChildren } from "react";

import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";

const variantsOfContainerOfPills = cva("gap-1", {
  defaultVariants: {
    display: "grow",
  },
  variants: {
    display: {
      flex: "flex flex-wrap",
      grid: "grid auto-cols-fr grid-flow-col *:grow",
      grow: "flex flex-wrap *:grow *:basis-39 @md/page:grow-0",
    },
  },
});

interface PropsOfContainerOfPills
  extends PropsWithChildren, VariantProps<typeof variantsOfContainerOfPills> {
  className?: string;
}

const ContainerOfPills = ({ children, className, display }: PropsOfContainerOfPills) => (
  <div className={cn(variantsOfContainerOfPills({ display }), className)}>{children}</div>
);

export { ContainerOfPills };
export type { PropsOfContainerOfPills };
