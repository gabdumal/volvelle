import type { ButtonProps as PrimitiveButtonProps } from "@base-ui/react";

import { IconArrowLeft, IconDatabaseX } from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { capitalizeFirst } from "@/lib/capitalize";

interface PropsOfNotFoundEntity {
  entityNameInPlural: string;
  entityNameInSingular: string;
  propsOfButton?: PrimitiveButtonProps;
}

const NotFoundEntity = ({
  entityNameInPlural,
  entityNameInSingular,
  propsOfButton,
}: PropsOfNotFoundEntity) => (
  <Empty className="border border-destructive/20 bg-destructive/5">
    <EmptyHeader>
      <EmptyMedia className="bg-destructive/10 text-destructive" variant="icon">
        <IconDatabaseX />
      </EmptyMedia>
      <EmptyTitle>
        {capitalizeFirst(entityNameInSingular)} does not exist
      </EmptyTitle>
      <EmptyDescription>
        This {entityNameInSingular} does not exist or could not be accessed.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button size="sm" variant="outline" {...propsOfButton}>
        <IconArrowLeft />
        Return to {entityNameInPlural}
      </Button>
    </EmptyContent>
  </Empty>
);

export type { PropsOfNotFoundEntity };
export { NotFoundEntity };
