import type { PropsWithChildren, ReactNode } from "react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { Page, type PropsOfPage } from "@/shared/components/layout/page";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfPageToDetailEntity extends PropsWithChildren {
  actions?: ReactNode;
  namesOfEntity: NamesOfEntity;
  subtitle?: string;
  width?: PropsOfPage["width"];
}

const PageToDetailEntity = ({
  actions,
  children,
  namesOfEntity,
  subtitle,
  width,
}: PropsOfPageToDetailEntity) => (
  <Page
    actions={actions}
    subtitle={subtitle}
    title={capitalizeFirst(namesOfEntity.singular)}
    width={width}
  >
    <div className="flex flex-col gap-3">{children}</div>
  </Page>
);

export { PageToDetailEntity };
export type { PropsOfPageToDetailEntity };
