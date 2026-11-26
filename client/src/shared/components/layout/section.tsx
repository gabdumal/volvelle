import { type PropsWithChildren, type ReactNode, useId } from "react";

import { HeadingSection } from "@/shared/components/layout/heading-section";

interface PropsOfSection extends PropsWithChildren {
  actions?: ReactNode;
  subtitle?: string;
  title: string;
}

const Section = ({ actions, children, subtitle, title }: PropsOfSection) => {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <HeadingSection id={headingId} level="h2" subtitle={subtitle} title={title} />
        {actions}
      </div>
      <div className="flex min-w-0 flex-col">{children}</div>
    </section>
  );
};

export { Section };
export type { PropsOfSection };
