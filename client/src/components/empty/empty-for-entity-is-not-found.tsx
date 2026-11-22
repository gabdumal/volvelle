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

interface PropsOfEmptyForEntityIsNotFound {
  nameOfEntityInPlural: string;
  nameOfEntityInSingular: string;
  propsOfButton?: PrimitiveButtonProps;
}

const EmptyForEntityIsNotFound = ({
  nameOfEntityInPlural,
  nameOfEntityInSingular,
  propsOfButton,
}: PropsOfEmptyForEntityIsNotFound) => (
  <Empty className="border border-destructive/20 bg-destructive/5">
    <EmptyHeader>
      <EmptyMedia className="bg-destructive/10 text-destructive" variant="icon">
        <IconDatabaseX />
      </EmptyMedia>
      <EmptyTitle>
        {capitalizeFirst(nameOfEntityInSingular)} does not exist
      </EmptyTitle>
      <EmptyDescription>
        This {nameOfEntityInSingular} does not exist or could not be accessed.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button size="sm" variant="outline" {...propsOfButton}>
        <IconArrowLeft />
        Return to {nameOfEntityInPlural}
      </Button>
    </EmptyContent>
  </Empty>
);

export type { PropsOfEmptyForEntityIsNotFound };
export { EmptyForEntityIsNotFound };
