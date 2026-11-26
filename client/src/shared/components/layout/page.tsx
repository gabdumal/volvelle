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
      md: "lg:w-max lg:max-w-[768px] lg:min-w-[min(768px,100%)]",
    },
  },
});

interface PropsOfPage extends PropsWithChildren, VariantProps<typeof pageVariants> {
  actions?: ReactNode;
  breadcrumbs?: ReactNode;
  subtitle?: string;
  title?: string;
}

const Page = ({ actions, breadcrumbs, children, subtitle, title, width }: PropsOfPage) => {
  const hasHeader =
    typeof title !== "undefined" ||
    typeof subtitle !== "undefined" ||
    typeof breadcrumbs !== "undefined" ||
    typeof actions !== "undefined";

  return (
    <section className="flex w-full grow flex-col items-center px-4 pt-2 pb-4">
      <div className={pageVariants({ width })}>
        {hasHeader ? (
          <header className="flex min-w-0 flex-col gap-2">
            {breadcrumbs}
            {typeof title === "undefined" ? null : (
              <HeadingSection subtitle={subtitle} title={title} />
            )}
            {typeof actions === "undefined" ? null : <ButtonsContainer>{actions}</ButtonsContainer>}
          </header>
        ) : null}
        <div className="flex w-full min-w-0 grow flex-col gap-6 pt-3">{children}</div>
      </div>
    </section>
  );
};

export { Page };
export type { PropsOfPage };
