import { IconZoomCancel } from "@tabler/icons-react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import {
  type PropsOfReturnToParentAction,
  ReturnToParentAction,
} from "@/shared/components/feedback/states/return-to-parent-action";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfStateOfMissingEntity {
  namesOfEntity: NamesOfEntity;
  returnToParent: PropsOfReturnToParentAction;
}

const StateOfMissingEntity = ({ namesOfEntity, returnToParent }: PropsOfStateOfMissingEntity) => {
  const title = `${capitalizeFirst(namesOfEntity.singular)} not found`;
  const description = `The requested ${namesOfEntity.singular} does not exist or may have been deleted.`;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <span aria-atomic="true" aria-live="polite" className="sr-only" role="status">
        {title}. {description}
      </span>
      <EmptyState description={description} icon={<IconZoomCancel />} title={title}>
        <ContainerOfButtons>
          <ReturnToParentAction {...returnToParent} />
        </ContainerOfButtons>
      </EmptyState>
    </div>
  );
};

export { StateOfMissingEntity };
export type { PropsOfStateOfMissingEntity };
