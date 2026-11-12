import type { PropsWithChildren } from "react";

import { IconChevronRight } from "@tabler/icons-react";
import { Link } from "react-router";

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";

const AMOUNT_OF_SKELETON_ITEMS = 6;

const SkeletonOfListItem = () => (
  <Item size="sm" variant="outline">
    <ItemContent>
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
    </ItemContent>
  </Item>
);

interface PropsOfListItem {
  description: string;
  name: string;
  to: string;
}

const ListItem = ({ description, name, to }: PropsOfListItem) => (
  <Item render={<Link to={to} />} role="listitem" size="sm" variant="outline">
    <ItemContent>
      <ItemTitle className="truncate">{name}</ItemTitle>
      <ItemDescription>
        {description || "No description provided."}
      </ItemDescription>
    </ItemContent>
    <ItemActions>
      <IconChevronRight />
    </ItemActions>
  </Item>
);

const List = ({ children }: PropsWithChildren) => (
  <ItemGroup className="grid @2xl/page:grid-cols-2">{children}</ItemGroup>
);

export type { PropsOfListItem };
export { AMOUNT_OF_SKELETON_ITEMS, List, ListItem, SkeletonOfListItem };
