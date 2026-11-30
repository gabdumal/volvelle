import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";
import { type PropsWithChildren, type ReactNode, useId } from "react";

import { HeadingBlock, type HeadingLevel } from "@/shared/components/layout/heading-block";

const variantsOfSection = cva("flex min-w-0 flex-col", {
  defaultVariants: {
    variant: "default",
  },
  variants: {
    variant: {
      "data-table": "gap-4",
      default: "gap-2",
    },
  },
});

const variantsOfSectionHeader = cva("flex min-w-0", {
  defaultVariants: {
    variant: "default",
  },
  variants: {
    variant: {
      "data-table": "flex-wrap items-start justify-between gap-3",
      default: "flex-col gap-2",
    },
  },
});

const variantsOfSectionContent = cva("flex min-w-0 flex-col", {
  defaultVariants: {
    variant: "default",
  },
  variants: {
    variant: {
      "data-table": "gap-3",
      default: "",
    },
  },
});

type HeadingLevelOfSection = Exclude<HeadingLevel, "h1">;

interface PropsOfSection extends PropsWithChildren, VariantProps<typeof variantsOfSection> {
  actions?: ReactNode;
  className?: string;
  headingLevel?: HeadingLevelOfSection;
  subtitle?: string;
  title: string;
}

const Section = ({
  actions,
  children,
  className,
  headingLevel = "h2",
  subtitle,
  title,
  variant,
}: PropsOfSection) => {
  const idOfHeading = useId();

  return (
    <section
      aria-labelledby={idOfHeading}
      className={cn(variantsOfSection({ variant }), className)}
    >
      <header className={variantsOfSectionHeader({ variant })}>
        <HeadingBlock id={idOfHeading} level={headingLevel} subtitle={subtitle} title={title} />
        {actions}
      </header>
      <div className={variantsOfSectionContent({ variant })}>{children}</div>
    </section>
  );
};

export { Section };
export type { PropsOfSection, HeadingLevelOfSection };
