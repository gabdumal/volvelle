import { IconArrowLeft, IconZoomCancel } from "@tabler/icons-react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { EmptyState } from "@/shared/components/feedback/empty-state";
import { ContainerOfButtons } from "@/shared/components/layout/container-of-buttons";
import { PageWithCenteredContent } from "@/shared/components/layout/page-with-centered-content";
import { Button, type ButtonProps } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";

type PropsOfActionOfPageForNotFoundEntity = Pick<ButtonProps, "render"> & {
  label: string;
};

const ActionOfPageForNotFoundEntity = ({ label, render }: PropsOfActionOfPageForNotFoundEntity) => (
  <Button nativeButton={false} render={render} size="sm">
    <IconArrowLeft />
    Return to {label}
  </Button>
);

interface PropsOfPageForNotFoundEntity {
  linkToList: PropsOfActionOfPageForNotFoundEntity["render"];
  namesOfEntity: NamesOfEntity;
  returnToLabel?: string;
}

const PageForNotFoundEntity = ({
  linkToList,
  namesOfEntity,
  returnToLabel,
}: PropsOfPageForNotFoundEntity) => {
  const assertedReturnToLabel =
    typeof returnToLabel === "undefined" ? namesOfEntity.plural : returnToLabel;

  return (
    <PageWithCenteredContent>
      <div>
        <EmptyState
          action={
            <ContainerOfButtons>
              <ActionOfPageForNotFoundEntity label={assertedReturnToLabel} render={linkToList} />
            </ContainerOfButtons>
          }
          description={`The requested ${namesOfEntity.singular} does not exist or may have been deleted.`}
          icon={<IconZoomCancel />}
          title={`${capitalizeFirst(namesOfEntity.singular)} not found`}
          variant="dashed"
        />
      </div>
    </PageWithCenteredContent>
  );
};

export { PageForNotFoundEntity };
export type { PropsOfPageForNotFoundEntity };
