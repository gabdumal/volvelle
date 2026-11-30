import type { PropsWithChildren } from "react";

type PropsOfContainerOfButtons = PropsWithChildren;

const ContainerOfButtons = ({ children }: PropsOfContainerOfButtons) => (
  <div className="flex grow flex-wrap gap-1 *:grow *:basis-39 @md/page:grow-0">{children}</div>
);

export { ContainerOfButtons };
export type { PropsOfContainerOfButtons };
