import type { ReactNode } from "react";

import { cn } from "cn";

import { HeadingSection, type PropsOfHeadingSection } from "./heading-section";

interface PropsOfHeader {
  buttons?: ReactNode[];
  propsOfHeadingSection: PropsOfHeadingSection;
}

const Header = ({ buttons, propsOfHeadingSection }: PropsOfHeader) => (
  <header className={cn("flex flex-col gap-2")}>
    <HeadingSection {...propsOfHeadingSection} />
    {typeof buttons === "undefined" ? null : (
      <section className={cn("grid gap-1", "@lg/page:grid-flow-col")}>
        {buttons}
      </section>
    )}
  </header>
);

export type { PropsOfHeader };
export { Header };
