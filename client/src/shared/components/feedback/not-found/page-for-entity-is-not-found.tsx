import { IconArrowLeft, IconZoomCancel } from "@tabler/icons-react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { EmptyDashed } from "@/shared/components/feedback/empty-dashed";
import { ButtonsContainer } from "@/shared/components/layout/buttons-container";
import { CenteredPage } from "@/shared/components/layout/centered-page";
import { Button, type ButtonProps } from "@/shared/components/ui/button";
import { capitalizeFirst } from "@/shared/lib/strings";

type PropsOfActionOfPageForEntityIsNotFound = Pick<ButtonProps, "render"> & {
  namesOfEntity: NamesOfEntity;
};

const ActionOfPageForEntityIsNotFound = ({
  namesOfEntity,
  render,
}: PropsOfActionOfPageForEntityIsNotFound) => (
  <Button nativeButton={false} render={render} size="sm">
    <IconArrowLeft />
    Return to {namesOfEntity.plural}
  </Button>
);

interface PropsOfPageForEntityIsNotFound {
  linkToList: PropsOfActionOfPageForEntityIsNotFound["render"];
  namesOfEntity: NamesOfEntity;
}

const PageForEntityIsNotFound = ({ linkToList, namesOfEntity }: PropsOfPageForEntityIsNotFound) => (
  <CenteredPage>
    <div>
      <EmptyDashed
        action={
          <ButtonsContainer>
            <ActionOfPageForEntityIsNotFound namesOfEntity={namesOfEntity} render={linkToList} />
          </ButtonsContainer>
        }
        description={`The requested ${namesOfEntity.singular} does not exist or may have been deleted.`}
        icon={<IconZoomCancel />}
        title={`${capitalizeFirst(namesOfEntity.singular)} not found`}
      />
    </div>
  </CenteredPage>
);

export { PageForEntityIsNotFound };
export type { PropsOfPageForEntityIsNotFound };
