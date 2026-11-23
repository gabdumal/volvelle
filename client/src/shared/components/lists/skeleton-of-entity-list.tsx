import { AMOUNT_OF_SKELETON_ITEMS, List, SkeletonOfListItem } from "@/shared/components/lists/list";
import { SearchInputSkeleton } from "@/shared/components/lists/search-input";

const SkeletonOfEntityList = () => (
  <div className="flex flex-col gap-3">
    <SearchInputSkeleton />
    <List>
      {Array.from({ length: AMOUNT_OF_SKELETON_ITEMS }, (_item, itemIndex) => (
        <SkeletonOfListItem key={itemIndex} />
      ))}
    </List>
  </div>
);

export { SkeletonOfEntityList };
