import { cn } from "cn";

import { ButtonsSection, type PropsOfButtonsSection } from "./buttons-section";
import { HeadingSection, type PropsOfHeadingSection } from "./heading-section";

interface PropsOfHeader {
  propsOfButtonsSection?: PropsOfButtonsSection;
  propsOfHeadingSection: PropsOfHeadingSection;
}

const Header = ({
  propsOfButtonsSection,
  propsOfHeadingSection,
}: PropsOfHeader) => (
  <header
    className={cn("flex flex-col gap-2", "lg:flex-row lg:justify-between")}
  >
    <HeadingSection {...propsOfHeadingSection} />
    {typeof propsOfButtonsSection === "undefined" ? null : (
      <ButtonsSection {...propsOfButtonsSection} />
    )}
  </header>
);

export type { PropsOfHeader };
export { Header };
