import { Item, ItemActions, ItemContent, ItemTitle } from "@/shared/components/ui/item";
import { Skeleton } from "@/shared/components/ui/skeleton";

const SkeletonOfMobileRowOfResource = () => (
  <Item size="sm" variant="outline">
    <ItemContent>
      <ItemTitle className="w-full">
        <Skeleton className="h-[24px] w-1/2" />
      </ItemTitle>
    </ItemContent>
    <ItemActions>
      <Skeleton className="size-4 rounded-full" />
    </ItemActions>
  </Item>
);

export { SkeletonOfMobileRowOfResource };
