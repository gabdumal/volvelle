import { Fragment, type ReactNode } from "react";

import { List } from "@/shared/components/lists/list";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfEntityList<TItem> {
  empty: ReactNode;
  getKey: (item: TItem) => string;
  items: readonly TItem[];
  renderItem: (item: TItem) => ReactNode;
}

const EntityList = <TItem,>({
  empty,
  getKey,
  items,
  renderItem,
}: PropsOfEntityList<TItem>): ReactNode =>
  items.length === EMPTY ? (
    empty
  ) : (
    <List>
      {items.map((item) => (
        <Fragment key={getKey(item)}>{renderItem(item)}</Fragment>
      ))}
    </List>
  );

export { EntityList };
export type { PropsOfEntityList };
