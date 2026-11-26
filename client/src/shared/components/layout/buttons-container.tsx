import type { PropsWithChildren } from "react";

type PropsOfButtonsContainer = PropsWithChildren;

const ButtonsContainer = ({ children }: PropsOfButtonsContainer) => (
  <div className="flex grow flex-wrap gap-1 *:grow *:basis-39 @md/page:grow-0">{children}</div>
);

export { ButtonsContainer };
export type { PropsOfButtonsContainer };
