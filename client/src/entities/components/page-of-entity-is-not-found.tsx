import type { ReactElement } from "react";

import type { DefinitionOfEntity } from "@/entities/definition-of-entity";
import type { EntityKey } from "@/entities/entity-key";

import { EmptyForEntityIsNotFound } from "@/entities/components/empty-for-entity-is-not-found";
import { CenteredPage } from "@/shared/components/layout/centered-page";

interface PropsOfPageOfEntityIsNotFound<TKey extends EntityKey> {
  definition: DefinitionOfEntity<TKey>;
  renderReturn: ReactElement;
}

const PageOfEntityIsNotFound = <TKey extends EntityKey>({
  definition,
  renderReturn,
}: PropsOfPageOfEntityIsNotFound<TKey>) => (
  <CenteredPage>
    <div>
      <EmptyForEntityIsNotFound definition={definition} renderReturn={renderReturn} />
    </div>
  </CenteredPage>
);

export { PageOfEntityIsNotFound };
export type { PropsOfPageOfEntityIsNotFound };
