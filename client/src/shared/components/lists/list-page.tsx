import {
  type QueryKey,
  type UseSuspenseQueryOptions,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Fragment, type ReactNode, useMemo } from "react";

import type { ListPagePreviewState } from "@/shared/components/lists/list-page-state";

import { Page } from "@/shared/components/layout/page";
import { List, SkeletonOfListItem } from "@/shared/components/lists/list";
import { SearchInput, SearchInputSkeleton } from "@/shared/components/lists/search-input";
import { EMPTY } from "@/shared/lib/utils";

const AMOUNT_OF_SKELETON_ITEMS = 6;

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

const LoadedListPage = <TItem, TQueryKey extends QueryKey>({
  actions,
  getKey,
  getSearchableText,
  onSearchChange,
  queryOptions,
  renderItem,
  searchLabel,
  searchQuery,
  subtitle,
  title,
}: PropsOfListPage<TItem, TQueryKey>) => {
  const { data: items } = useSuspenseQuery(queryOptions);
  const normalizedSearchQuery = searchQuery.trim().toLocaleLowerCase();
  const filteredItems = useMemo(
    () =>
      items.filter((item) =>
        getSearchableText(item).toLocaleLowerCase().includes(normalizedSearchQuery),
      ),
    [getSearchableText, items, normalizedSearchQuery],
  );

  const listIsEmpty = items.length === EMPTY;
  const noResultsWereFound = !listIsEmpty && filteredItems.length === EMPTY;

  return (
    <Page actions={actions} subtitle={subtitle} title={title}>
      <div className="flex flex-col gap-3">
        {listIsEmpty ? null : (
          <SearchInput
            amountOfResults={filteredItems.length}
            aria-label={searchLabel}
            onChange={(event) => {
              onSearchChange(event.currentTarget.value);
            }}
            value={searchQuery}
          />
        )}

        {(() => {
          if (listIsEmpty) {
            return <div>TODO: Empty</div>;
          } else if (noResultsWereFound) {
            return <div>TODO: No results</div>;
          }
          return (
            <List>
              {filteredItems.map((item) => (
                <Fragment key={getKey(item)}>{renderItem(item)}</Fragment>
              ))}
            </List>
          );
        })()}
      </div>
    </Page>
  );
};

interface PropsOfListPage<TItem, TQueryKey extends QueryKey> {
  actions?: ReactNode;
  getKey: (item: TItem) => string;
  getSearchableText: (item: TItem) => string;
  onSearchChange: (value: string) => void;
  previewState?: ListPagePreviewState;
  queryOptions: UseSuspenseQueryOptions<TItem[], Error, TItem[], TQueryKey>;
  renderItem: (item: TItem) => ReactNode;
  searchLabel: string;
  searchQuery: string;
  subtitle?: string;
  title: string;
}

const ListPage = <TItem, TQueryKey extends QueryKey>(props: PropsOfListPage<TItem, TQueryKey>) => {
  // Preview states intentionally bypass the query observer and backend request.
  if (typeof props.previewState !== "undefined") {
    return <div>TODO: Undefined</div>;
  }

  return <LoadedListPage {...props} />;
};

export { ListPage };
export type { PropsOfListPage };
