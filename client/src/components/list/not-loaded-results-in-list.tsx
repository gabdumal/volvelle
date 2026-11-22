import type { ButtonProps as PrimitiveButtonProps } from "@base-ui/react";

import { IconRefresh } from "@tabler/icons-react";

import { EmptyForDataIsNotLoaded } from "@/components/empty/empty-for-data-is-not-loaded";
import { Button } from "@/components/ui/button";
import { capitalizeFirst } from "@/lib/capitalize";

interface PropsOfNotLoadedResultsInList {
  nameOfItemInPlural: string;
  propsOfButton: PrimitiveButtonProps;
}

const NotLoadedResultsInList = ({
  nameOfItemInPlural,
  propsOfButton,
}: PropsOfNotLoadedResultsInList) => (
  <EmptyForDataIsNotLoaded
    content={
      <Button size="sm" variant="outline" {...propsOfButton}>
        <IconRefresh />
        Try again
      </Button>
    }
    description={`It was not possible to load your ${nameOfItemInPlural}. Check the application status and try again.`}
    title={`${capitalizeFirst(nameOfItemInPlural)} could not be loaded`}
  />
);

export type { PropsOfNotLoadedResultsInList };
export { NotLoadedResultsInList };
