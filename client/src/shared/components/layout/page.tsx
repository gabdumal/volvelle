import type { PropsWithChildren, ReactNode } from "react";

import { type VariantProps, cva } from "class-variance-authority";
import { cn } from "cn";

import { ButtonsContainer } from "@/shared/components/layout/buttons-container";
import { HeadingSection } from "@/shared/components/layout/heading-section";

const pageVariants = cva(cn("@container/page flex w-full grow flex-col gap-3", "w-full"), {
  defaultVariants: {
    width: "md",
  },
  variants: {
    width: {
      full: "",
      md: "lg:w-max lg:max-w-[768px] lg:min-w-[768px]",
    },
  },
});

interface PropsOfPage extends PropsWithChildren, VariantProps<typeof pageVariants> {
  actions?: ReactNode;
  subtitle?: string;
  title?: string;
}

const Page = ({ actions, children, subtitle, title, width }: PropsOfPage) => (
  <section className="flex w-full grow flex-col items-center px-4 pt-2 pb-4">
    <div className={pageVariants({ width })}>
      {typeof title === "undefined" ? null : (
        <header className="flex flex-col gap-2">
          <HeadingSection subtitle={subtitle} title={title} />
          {typeof actions === "undefined" ? null : <ButtonsContainer>{actions}</ButtonsContainer>}
        </header>
      )}
      <div className="flex w-full grow flex-col pt-3">{children}</div>
    </div>
  </section>
);

export { Page };
export type { PropsOfPage };
