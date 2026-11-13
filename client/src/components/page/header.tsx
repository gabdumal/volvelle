import type { ReactNode } from "react";

import { cn } from "cn";

import { ButtonsContainer } from "@/components/page/buttons-container";

import { HeadingSection, type PropsOfHeadingSection } from "./heading-section";

interface PropsOfHeader {
  buttons?: ReactNode[];
  propsOfHeadingSection: PropsOfHeadingSection;
}

const Header = ({ buttons, propsOfHeadingSection }: PropsOfHeader) => (
  <header className={cn("flex flex-col gap-2")}>
    <HeadingSection {...propsOfHeadingSection} />
    {typeof buttons === "undefined" ? null : (
      <ButtonsContainer>{buttons}</ButtonsContainer>
    )}
  </header>
);

export type { PropsOfHeader };
export { Header };
