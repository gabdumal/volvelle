import type { ButtonProps as PrimitiveButtonProps } from "@base-ui/react";

import { IconRefresh } from "@tabler/icons-react";

import { NotLoaded } from "@/components/not-loaded";
import { Button } from "@/components/ui/button";
import { capitalizeFirst } from "@/lib/capitalize";

interface PropsOfNotLoadedEntity {
  entityNameInSingular: string;
  propsOfButton: PrimitiveButtonProps;
}

const NotLoadedEntity = ({
  entityNameInSingular,
  propsOfButton,
}: PropsOfNotLoadedEntity) => (
  <NotLoaded
    content={
      <Button size="sm" variant="outline" {...propsOfButton}>
        <IconRefresh />
        Try again
      </Button>
    }
    description={`It was not possible to load your ${entityNameInSingular}. Check the application status and try again.`}
    title={`${capitalizeFirst(entityNameInSingular)} could not be loaded`}
  />
);

export type { PropsOfNotLoadedEntity };
export { NotLoadedEntity };
