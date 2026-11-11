import type { PropsWithChildren } from "react";

import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

import { Header, type PropsOfHeader } from "./header";

const pageVariants = cva(cn("@container/page flex flex-col gap-3", "w-full"), {
  defaultVariants: {
    width: "xl",
  },
  variants: {
    width: {
      full: "",
      xl: "lg:w-max lg:max-w-xl lg:min-w-xl",
    },
  },
});

interface PropsOfPage
  extends PropsWithChildren, VariantProps<typeof pageVariants> {
  propsOfHeader?: PropsOfHeader;
}

const Page = ({ children, propsOfHeader, width }: PropsOfPage) => (
  <section className="flex w-full grow justify-center px-4 pt-2 pb-4">
    <div className={pageVariants({ width })}>
      {typeof propsOfHeader === "undefined" ? null : (
        <Header {...propsOfHeader} />
      )}
      <div className="flex flex-col pt-3">{children}</div>
    </div>
  </section>
);

export type { PropsOfPage };
export { Page };
