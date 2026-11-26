import type { ReactElement } from "react";

import { IconZoomCancel } from "@tabler/icons-react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { ButtonsContainer } from "@/shared/components/layout/buttons-container";
import { CenteredPage } from "@/shared/components/layout/centered-page";
import { capitalizeFirst } from "@/shared/lib/strings";

import { EmptyDashed } from "./empty-dashed";

interface PropsOfPageForEntityIsNotFound {
  action: ReactElement;
  description: string;
  namesOfEntity: NamesOfEntity;
}

const PageForEntityIsNotFound = ({
  action,
  description,
  namesOfEntity,
}: PropsOfPageForEntityIsNotFound) => (
  <CenteredPage>
    <div>
      <EmptyDashed
        action={<ButtonsContainer>{action}</ButtonsContainer>}
        description={description}
        icon={<IconZoomCancel />}
        title={`${capitalizeFirst(namesOfEntity.singular)} not found`}
      />
    </div>
  </CenteredPage>
);

export { PageForEntityIsNotFound };
