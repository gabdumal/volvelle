import type { PropsWithChildren, ReactNode } from "react";

import { Page, type PropsOfPage } from "@/shared/components/layout/page";

interface PropsOfPageToDetailEntity<TEntity extends { name: string }> extends PropsWithChildren {
  actions?: ReactNode;
  entity: TEntity;
  subtitle?: string;
  width?: PropsOfPage["width"];
}

const PageToDetailEntity = <TEntity extends { name: string }>({
  actions,
  children,
  entity,
  subtitle,
  width,
}: PropsOfPageToDetailEntity<TEntity>) => (
  <Page actions={actions} subtitle={subtitle} title={entity.name} width={width}>
    <div className="flex flex-col gap-3">{children}</div>
  </Page>
);

export { PageToDetailEntity };
export type { PropsOfPageToDetailEntity };
