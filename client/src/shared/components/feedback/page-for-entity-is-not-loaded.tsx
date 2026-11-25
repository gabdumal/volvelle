import { EmptyForEntityIsNotLoaded } from "@/shared/components/feedback/empty-for-entity-is-not-loaded";
import { CenteredPage } from "@/shared/components/layout/centered-page";

interface PropsOfPageForEntityIsNotLoaded {
  nameOfEntity: string;
  onRetry: () => void;
}

const PageForEntityIsNotLoaded = ({ nameOfEntity, onRetry }: PropsOfPageForEntityIsNotLoaded) => (
  <CenteredPage>
    <div>
      <EmptyForEntityIsNotLoaded nameOfEntity={nameOfEntity} onRetry={onRetry} />
    </div>
  </CenteredPage>
);

export { PageForEntityIsNotLoaded };
export type { PropsOfPageForEntityIsNotLoaded };
