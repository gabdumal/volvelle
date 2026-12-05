import { IconZoomCancel } from "@tabler/icons-react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import {
  type PropsOfReturnToParentAction,
  ReturnToParentAction,
} from "@/shared/components/feedback/states/return-to-parent-action";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfNotFoundEntityState {
  namesOfEntity: NamesOfEntity;
  returnToParent: PropsOfReturnToParentAction;
}

const NotFoundEntityState = ({ namesOfEntity, returnToParent }: PropsOfNotFoundEntityState) => (
  <EmptyState
    description={`The requested ${namesOfEntity.singular} does not exist or may have been deleted.`}
    icon={<IconZoomCancel />}
    title={`${capitalizeFirst(namesOfEntity.singular)} not found`}
  >
    <ContainerOfButtons>
      <ReturnToParentAction {...returnToParent} />
    </ContainerOfButtons>
  </EmptyState>
);

export { NotFoundEntityState };
export type { PropsOfNotFoundEntityState };
