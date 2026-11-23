import type { PropsWithChildren } from "react";

import { HeadingSection } from "@/shared/components/layout/heading-section";

interface PropsOfSection extends PropsWithChildren {
  subtitle?: string;
  title: string;
}

const Section = ({ children, subtitle, title }: PropsOfSection) => (
  <section className="flex flex-col gap-2">
    <HeadingSection level="h2" subtitle={subtitle} title={title} />
    <div className="flex flex-col">{children}</div>
  </section>
);

export { Section };
export type { PropsOfSection };
