import { cn } from "cn";

import { Page, type PropsOfPage } from "@/shared/components/layout/page";

type PropsOfCenteredPage = PropsOfPage;

const CenteredPage = ({ children, ...props }: PropsOfCenteredPage) => (
  <Page {...props}>
    <div
      className={cn(
        "flex grow flex-col items-center justify-center gap-3 text-center",
        "@2xl/page:-mt-17",
      )}
    >
      {children}
    </div>
  </Page>
);

export { CenteredPage };
