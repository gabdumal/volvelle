import type { ReactElement } from "react";

import { IconChevronRight } from "@tabler/icons-react";

import { Item, ItemActions, ItemContent, ItemTitle } from "@/shared/components/ui/item";
import { Skeleton } from "@/shared/components/ui/skeleton";

interface PropsOfMobileRowOfResource {
  name: string;
  render: ReactElement;
}

const SkeletonOfMobileRowOfResource = () => (
  <Item size="sm" variant="outline">
    <ItemContent>
      <ItemTitle className="w-full">
        <Skeleton className="h-6 w-1/2" />
      </ItemTitle>
    </ItemContent>
    <ItemActions>
      <Skeleton className="size-4 rounded-full" />
    </ItemActions>
  </Item>
);

const MobileRowOfResource = ({ name, render }: PropsOfMobileRowOfResource) => (
  <Item render={render} size="sm" variant="outline">
    <ItemContent>
      <ItemTitle className="max-w-full truncate text-foreground">{name}</ItemTitle>
    </ItemContent>
    <ItemActions>
      <IconChevronRight aria-hidden="true" />
    </ItemActions>
  </Item>
);

export { MobileRowOfResource, SkeletonOfMobileRowOfResource };
export type { PropsOfMobileRowOfResource };
