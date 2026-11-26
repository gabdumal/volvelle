import type { PropsWithChildren } from "react";

type PropsOfButtonsContainer = PropsWithChildren;

const ButtonsContainer = ({ children }: PropsOfButtonsContainer) => (
  <section className="flex grow flex-wrap gap-1 *:grow *:basis-39 @lg/page:grow-0">
    {children}
  </section>
);

export { ButtonsContainer };
export type { PropsOfButtonsContainer };
