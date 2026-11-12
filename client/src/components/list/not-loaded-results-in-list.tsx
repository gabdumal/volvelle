import type { ButtonProps as PrimitiveButtonProps } from "@base-ui/react";

import { IconRefresh } from "@tabler/icons-react";

import { NotLoaded } from "@/components/not-loaded";
import { Button } from "@/components/ui/button";
import { capitalizeFirst } from "@/lib/capitalize";

interface PropsOfNotLoadedResultsInList {
  itemNameInPlural: string;
  propsOfButton: PrimitiveButtonProps;
}

const NotLoadedResultsInList = ({
  itemNameInPlural,
  propsOfButton,
}: PropsOfNotLoadedResultsInList) => (
  <NotLoaded
    content={
      <Button size="sm" variant="outline" {...propsOfButton}>
        <IconRefresh />
        Try again
      </Button>
    }
    description={`It was not possible to load your ${itemNameInPlural}. Check the application status and try again.`}
    title={`${capitalizeFirst(itemNameInPlural)} could not be loaded`}
  />
);

export type { PropsOfNotLoadedResultsInList };
export { NotLoadedResultsInList };
