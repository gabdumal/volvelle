import { cn } from "cn";

import { Page, type PropsOfPage } from "@/shared/components/layout/page";

type PropsOfPageWithCenteredContent = PropsOfPage;

const PageWithCenteredContent = ({ children, ...props }: PropsOfPageWithCenteredContent) => (
  <Page {...props}>
    <div
      className={cn(
        "flex grow flex-col items-center justify-center gap-3 text-center",
        "@2xl/page:pb-17",
      )}
    >
      {children}
    </div>
  </Page>
);

export { PageWithCenteredContent };
