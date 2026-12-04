import type { PropsWithChildren, ReactNode } from "react";

import { Page } from "@/shared/components/layout/page";

interface PropsOfPageForResourceDetails extends PropsWithChildren {
  actions?: ReactNode;
  breadcrumbs: ReactNode;
  title: string;
}

/** Shared shell for resource detail pages; feature pages own their sections and actions. */
const PageForResourceDetails = ({
  actions,
  breadcrumbs,
  children,
  title,
}: PropsOfPageForResourceDetails) => (
  <Page actions={actions} breadcrumbs={breadcrumbs} title={title} width="full">
    {children}
  </Page>
);

export { PageForResourceDetails };
export type { PropsOfPageForResourceDetails };
