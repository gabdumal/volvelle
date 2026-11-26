import type { PropsWithChildren, ReactElement } from "react";

import { IconChevronRight } from "@tabler/icons-react";

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/shared/components/ui/item";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { EMPTY } from "@/shared/lib/utils";

const getDescriptionOfListItem = (description: string): string =>
  description.length > EMPTY ? description : "No description provided.";

const SkeletonOfItemOnList = () => (
  <Item size="sm" variant="outline">
    <ItemContent>
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
    </ItemContent>
  </Item>
);

interface PropsOfItemOnList {
  description: string;
  name: string;
  render?: ReactElement;
}

const ItemOnList = ({ description, name, render }: PropsOfItemOnList) => (
  <Item render={render} role="listitem" size="sm" variant="outline">
    <ItemContent>
      <ItemTitle className="truncate">{name}</ItemTitle>
      <ItemDescription>{getDescriptionOfListItem(description)}</ItemDescription>
    </ItemContent>
    {typeof render === "undefined" ? null : (
      <ItemActions>
        <IconChevronRight />
      </ItemActions>
    )}
  </Item>
);

const List = ({ children }: PropsWithChildren) => (
  <ItemGroup className="grid @2xl/page:grid-cols-2">{children}</ItemGroup>
);

export { List, ItemOnList, SkeletonOfItemOnList };
export type { PropsOfItemOnList };
