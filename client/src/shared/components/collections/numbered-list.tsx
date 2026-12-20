import { type Key, type ReactNode, useId, useState } from "react";

import { ContainerOfPills } from "@/shared/components/layout/container-of-pills";
import { Button } from "@/shared/components/ui/button";
import { INDEX_OF_FIRST } from "@/shared/lib/utils";

interface OptionsOfShowMore {
  countOfInitiallyVisibleItems: number;
  labelOfItems: string;
}

interface PropsOfNumberedList<TItem> {
  ariaLabel: string;
  getKey: (item: TItem, index: number) => Key;
  getNumber: (item: TItem, index: number) => number;
  items: readonly TItem[];
  renderItem: (item: TItem, index: number) => ReactNode;
  showMore?: OptionsOfShowMore | null;
}

const NumberedList = <TItem,>({
  ariaLabel,
  getKey,
  getNumber,
  items,
  renderItem,
  showMore = null,
}: PropsOfNumberedList<TItem>) => {
  const [areAllItemsVisible, setAreAllItemsVisible] = useState(false);
  const idOfList = useId();
  const showMoreOptions =
    showMore !== null && items.length > showMore.countOfInitiallyVisibleItems ? showMore : null;
  const itemsToDisplay =
    showMoreOptions !== null && !areAllItemsVisible
      ? items.slice(INDEX_OF_FIRST, showMoreOptions.countOfInitiallyVisibleItems)
      : items;

  const list = (
    <ol aria-label={ariaLabel} className="flex flex-col gap-2" id={idOfList}>
      {itemsToDisplay.map((item, index) => (
        <li className="flex min-w-0 gap-3 rounded-2xl border p-3" key={getKey(item, index)}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium tabular-nums">
            {getNumber(item, index).toLocaleString()}
          </span>
          {renderItem(item, index)}
        </li>
      ))}
    </ol>
  );

  if (showMoreOptions === null) {
    return list;
  }

  return (
    <div className="flex flex-col gap-3">
      {list}
      <ContainerOfPills className="justify-center" display="flex">
        <Button
          aria-controls={idOfList}
          aria-expanded={areAllItemsVisible}
          onClick={() => {
            setAreAllItemsVisible(!areAllItemsVisible);
          }}
          size="xs"
          variant="ghost"
        >
          {areAllItemsVisible
            ? `Show fewer ${showMoreOptions.labelOfItems}`
            : `Show all ${items.length.toLocaleString()} ${showMoreOptions.labelOfItems}`}
        </Button>
      </ContainerOfPills>
    </div>
  );
};

export { NumberedList };
export type { PropsOfNumberedList };
