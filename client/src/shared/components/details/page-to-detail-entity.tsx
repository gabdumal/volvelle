import type { PropsWithChildren, ReactNode } from "react";

import { Page, type PropsOfPage } from "@/shared/components/layout/page";
import { Skeleton } from "@/shared/components/ui/skeleton";

// TODO: check this gap
const SkeletonOfPageToDetailEntity = () => (
  <Page>
    <div className="flex flex-col gap-2">
      <Skeleton className="h-9 w-64 max-w-full" />
      <Skeleton className="h-4 w-80 max-w-full" />
      <div className="flex gap-2 pt-1">
        <Skeleton className="h-9 w-24 grow" />
      </div>
    </div>
    <div className="flex flex-col gap-5 pt-3">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  </Page>
);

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

export { PageToDetailEntity, SkeletonOfPageToDetailEntity };
export type { PropsOfPageToDetailEntity };
