import type { PropsWithChildren } from "react";

import { cn } from "cn";

type PropsOfButtonsSection = PropsWithChildren;

const ButtonsSection = ({ children }: PropsOfButtonsSection) => (
  <section className={cn("grid gap-1", "lg:grid-flow-col")}>{children}</section>
);

export type { PropsOfButtonsSection };
export { ButtonsSection };
