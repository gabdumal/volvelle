import type { ButtonProps as PrimitiveButtonProps } from "@base-ui/react";

import { IconRefresh } from "@tabler/icons-react";

import { NotLoaded } from "@/components/not-loaded";
import { Button } from "@/components/ui/button";
import { capitalizeFirst } from "@/lib/capitalize";

interface PropsOfNotLoadedEntity {
  itemNameInSingular: string;
  propsOfButton: PrimitiveButtonProps;
}

const NotLoadedEntity = ({
  itemNameInSingular,
  propsOfButton,
}: PropsOfNotLoadedEntity) => (
  <NotLoaded
    content={
      <Button size="sm" variant="outline" {...propsOfButton}>
        <IconRefresh />
        Try again
      </Button>
    }
    description={`It was not possible to load your ${itemNameInSingular}. Check the application status and try again.`}
    title={`${capitalizeFirst(itemNameInSingular)} could not be loaded`}
  />
);

export type { PropsOfNotLoadedEntity };
export { NotLoadedEntity };
