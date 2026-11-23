import type { DefinitionOfEntity } from "@/entities/definition-of-entity";

import { CenteredPage } from "@/shared/components/layout/centered-page";
import { EmptyForNotLoadedResultsInList } from "@/shared/components/lists/empty-for-not-loaded-results-in-list";

interface PropsOfErrorOfEntityList {
  definition: DefinitionOfEntity;
  onRetry: () => Promise<void>;
}

const ErrorOfEntityList = ({ definition, onRetry }: PropsOfErrorOfEntityList) => (
  <CenteredPage>
    <div>
      <EmptyForNotLoadedResultsInList definition={definition} onRetry={onRetry} />
    </div>
  </CenteredPage>
);

export { ErrorOfEntityList };
export type { PropsOfErrorOfEntityList };
