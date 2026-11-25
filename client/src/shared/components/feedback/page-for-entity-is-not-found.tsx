import type { ReactNode } from "react";

import { IconAlertCircle } from "@tabler/icons-react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { CenteredPage } from "@/shared/components/layout/centered-page";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/components/ui/empty";
import { capitalizeFirst } from "@/shared/lib/strings";

interface PropsOfPageForEntityIsNotFound {
  action: ReactNode;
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
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <IconAlertCircle />
          </EmptyMedia>
          <EmptyTitle>{capitalizeFirst(namesOfEntity.singular)} not found</EmptyTitle>
          <EmptyDescription>{description}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>{action}</EmptyContent>
      </Empty>
    </div>
  </CenteredPage>
);

export { PageForEntityIsNotFound };
