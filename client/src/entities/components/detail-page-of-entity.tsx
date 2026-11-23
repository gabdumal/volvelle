import type { PropsWithChildren, ReactNode } from "react";

import type { EntityOfDetails } from "@/entities/is-entity-of-details";

import { getDescriptionOfEntity } from "@/entities/description-of-entity";
import { Page } from "@/shared/components/layout/page";
import { Section } from "@/shared/components/layout/section";

interface PropsOfDetailPageOfEntity<TEntity extends EntityOfDetails> extends PropsWithChildren {
  actions?: ReactNode;
  entity: TEntity;
  subtitle?: string;
}

const DetailPageOfEntity = <TEntity extends EntityOfDetails>({
  actions,
  children,
  entity,
  subtitle,
}: PropsOfDetailPageOfEntity<TEntity>) => (
  <Page actions={actions} subtitle={subtitle} title={entity.name}>
    <div className="flex flex-col gap-3">
      <Section title="Description">
        <p>{getDescriptionOfEntity(entity.description)}</p>
      </Section>
      {children}
    </div>
  </Page>
);

export { DetailPageOfEntity };
export type { PropsOfDetailPageOfEntity };
