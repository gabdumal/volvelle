import { Item, ItemActions, ItemContent, ItemTitle } from "@/shared/components/ui/item";
import { Skeleton } from "@/shared/components/ui/skeleton";

const SkeletonOfMobileRowOfResource = () => (
  <Item size="sm" variant="outline">
    <ItemContent>
      <ItemTitle className="w-full">
        <Skeleton className="h-4 w-1/2" />
      </ItemTitle>
      <div className="w-full">
        <Skeleton className="h-3 w-4/5" />
      </div>
    </ItemContent>
    <ItemActions>
      <Skeleton className="size-4 rounded-full" />
    </ItemActions>
  </Item>
);

export { SkeletonOfMobileRowOfResource };
