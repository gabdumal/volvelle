import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";
import { type PropsWithChildren, type ReactNode, useId } from "react";

import { HeadingBlock, type HeadingLevel } from "@/shared/components/layout/heading-block";

import { ContainerOfPills, type PropsOfContainerOfPills } from "./container-of-pills";

const variantsOfSectionHeader = cva("min-w-0 gap-2", {
  defaultVariants: {
    display: "default",
  },
  variants: {
    display: {
      default: "flex flex-col",
      grid: "grid grid-flow-col grid-cols-[1fr_auto]",
      inline: "flex flex-wrap items-center justify-between",
    },
  },
});

type HeadingLevelOfSection = Exclude<HeadingLevel, "h1">;

interface PropsOfSection extends PropsWithChildren, VariantProps<typeof variantsOfSectionHeader> {
  className?: string;
  displayOfPills?: PropsOfContainerOfPills["display"];
  headingLevel?: HeadingLevelOfSection;
  pills?: ReactNode;
  subtitle?: string;
  title: string;
}

const Section = ({
  children,
  className,
  display,
  displayOfPills,
  headingLevel = "h2",
  pills,
  subtitle,
  title,
}: PropsOfSection) => {
  const idOfHeading = useId();

  return (
    <section aria-labelledby={idOfHeading} className={cn("flex min-w-0 flex-col gap-3", className)}>
      <header className={variantsOfSectionHeader({ display })}>
        <HeadingBlock id={idOfHeading} level={headingLevel} subtitle={subtitle} title={title} />

        {typeof pills === "undefined" ? null : (
          <ContainerOfPills display={displayOfPills}>{pills}</ContainerOfPills>
        )}
      </header>

      <div className="flex min-w-0 flex-col gap-6">{children}</div>
    </section>
  );
};

export { Section };
export type { PropsOfSection, HeadingLevelOfSection };
