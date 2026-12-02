import type { PropsWithChildren, ReactNode } from "react";

import { type VariantProps, cva } from "class-variance-authority";

import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { HeadingBlock } from "@/shared/components/layout/heading-block";

const variantsOfPage = cva("@container/page flex w-full grow flex-col gap-3", {
  defaultVariants: {
    width: "standard",
  },
  variants: {
    width: {
      full: "",
      standard: "max-w-3xl",
    },
  },
});

interface PropsOfPage extends PropsWithChildren, VariantProps<typeof variantsOfPage> {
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
    <div className="flex w-full grow flex-col items-center px-4 pt-2 pb-4">
      <div className={variantsOfPage({ width })}>
        {hasHeader ? (
          <header className="flex min-w-0 flex-col gap-2">
            {breadcrumbs}
            {typeof title === "undefined" ? null : (
              <HeadingBlock subtitle={subtitle} title={title} />
            )}
            {typeof actions === "undefined" ? null : (
              <ContainerOfButtons>{actions}</ContainerOfButtons>
            )}
          </header>
        ) : null}
        <div className="flex w-full min-w-0 grow flex-col gap-6 pt-3">{children}</div>
      </div>
    </div>
  );
};

export { Page };
export type { PropsOfPage };
