import type { PropsWithChildren } from "react";

import { cn } from "cn";

type PropsOfButtonsContainer = PropsWithChildren;

const ButtonsContainer = ({ children }: PropsOfButtonsContainer) => (
  <section className={cn("grid gap-1", "@lg/page:grid-flow-col")}>
    {children}
  </section>
);

export type { PropsOfButtonsContainer };
export { ButtonsContainer };
