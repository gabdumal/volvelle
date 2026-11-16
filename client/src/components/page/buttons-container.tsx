import type { PropsWithChildren } from "react";

type PropsOfButtonsContainer = PropsWithChildren;

const ButtonsContainer = ({ children }: PropsOfButtonsContainer) => (
  <section className="flex flex-wrap gap-1 *:grow *:basis-39">
    {children}
  </section>
);

export type { PropsOfButtonsContainer };
export { ButtonsContainer };
