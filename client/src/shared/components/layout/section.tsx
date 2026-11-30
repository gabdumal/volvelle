import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";
import { type PropsWithChildren, type ReactNode, useId } from "react";

import { HeadingBlock, type HeadingLevel } from "@/shared/components/layout/heading-block";

const sectionVariants = cva("flex min-w-0 flex-col", {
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

const sectionHeaderVariants = cva("flex min-w-0", {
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

const sectionContentVariants = cva("flex min-w-0 flex-col", {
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

type SectionHeadingLevel = Exclude<HeadingLevel, "h1">;

interface PropsOfSection extends PropsWithChildren, VariantProps<typeof sectionVariants> {
  actions?: ReactNode;
  className?: string;
  headingLevel?: SectionHeadingLevel;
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
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className={cn(sectionVariants({ variant }), className)}>
      <header className={sectionHeaderVariants({ variant })}>
        <HeadingBlock id={headingId} level={headingLevel} subtitle={subtitle} title={title} />
        {actions}
      </header>
      <div className={sectionContentVariants({ variant })}>{children}</div>
    </section>
  );
};

export { Section };
export type { PropsOfSection, SectionHeadingLevel };
