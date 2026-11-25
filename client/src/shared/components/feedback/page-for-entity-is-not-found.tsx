import type { ReactElement } from "react";

import { IconAlertCircle } from "@tabler/icons-react";

import type { NamesOfEntity } from "@/shared/lib/entity";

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
        action={action}
        description={description}
        icon={<IconAlertCircle />}
        title={`${capitalizeFirst(namesOfEntity.singular)} not found`}
      />
    </div>
  </CenteredPage>
);

export { PageForEntityIsNotFound };
