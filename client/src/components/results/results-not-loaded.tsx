import type { ButtonProps as PrimitiveButtonProps } from "@base-ui/react";

import { IconRefresh, IconSearch } from "@tabler/icons-react";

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

interface PropsOfResultsNotLoaded {
  entityNameInPlural: string;
  propsOfButton: PrimitiveButtonProps;
}

const ResultsNotLoaded = ({
  entityNameInPlural,
  propsOfButton,
}: PropsOfResultsNotLoaded) => (
  <Empty className="border border-destructive/20 bg-destructive/5">
    <EmptyHeader>
      <EmptyMedia className="bg-destructive/10 text-destructive" variant="icon">
        <IconSearch />
      </EmptyMedia>
      <EmptyTitle>
        {capitalizeFirst(entityNameInPlural)} could not be loaded
      </EmptyTitle>
      <EmptyDescription>
        It was not possible to read your {entityNameInPlural}. Check the
        application status and try again.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button size="sm" variant="outline" {...propsOfButton}>
        <IconRefresh />
        Try again
      </Button>
    </EmptyContent>
  </Empty>
);

export type { PropsOfResultsNotLoaded };
export { ResultsNotLoaded };
