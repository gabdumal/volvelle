import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";
import { type PropsWithChildren, type ReactNode, useId } from "react";

import { HeadingSection } from "@/shared/components/layout/heading-section";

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

interface PropsOfSection extends PropsWithChildren, VariantProps<typeof sectionVariants> {
  actions?: ReactNode;
  className?: string;
  subtitle?: string;
  title: string;
}

const Section = ({ actions, children, className, subtitle, title, variant }: PropsOfSection) => {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className={cn(sectionVariants({ variant }), className)}>
      <div className={sectionHeaderVariants({ variant })}>
        <HeadingSection id={headingId} level="h2" subtitle={subtitle} title={title} />
        {actions}
      </div>
      <div className={sectionContentVariants({ variant })}>{children}</div>
    </section>
  );
};

export { Section };
export type { PropsOfSection };
