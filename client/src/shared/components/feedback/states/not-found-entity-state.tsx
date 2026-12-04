import { IconArrowLeft, IconZoomCancel } from "@tabler/icons-react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { Button, type ButtonProps } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfNotFoundEntityState {
  linkToList: ButtonProps["render"];
  namesOfEntity: NamesOfEntity;
  returnToLabel?: string;
}

const NotFoundEntityState = ({
  linkToList,
  namesOfEntity,
  returnToLabel,
}: PropsOfNotFoundEntityState) => {
  const labelOfReturnTarget = returnToLabel ?? namesOfEntity.plural;

  return (
    <EmptyState
      description={`The requested ${namesOfEntity.singular} does not exist or may have been deleted.`}
      icon={<IconZoomCancel />}
      title={`${capitalizeFirst(namesOfEntity.singular)} not found`}
    >
      <ContainerOfButtons>
        <Button nativeButton={false} render={linkToList} size="sm">
          <IconArrowLeft />
          Return to {labelOfReturnTarget}
        </Button>
      </ContainerOfButtons>
    </EmptyState>
  );
};

export { NotFoundEntityState };
export type { PropsOfNotFoundEntityState };
