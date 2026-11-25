import {
  type QueryKey,
  type UseSuspenseQueryOptions,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Fragment, type ReactNode, Suspense, useMemo } from "react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { Page } from "@/shared/components/layout/page";
import { EmptyForNotFoundResultsInList } from "@/shared/components/lists/empty-for-not-found-results-in-list";
import { EmptyList } from "@/shared/components/lists/empty-list";
import { List, SkeletonOfListItem } from "@/shared/components/lists/list";
import { SearchInput, SearchInputSkeleton } from "@/shared/components/lists/search-input";
import { capitalizeFirst } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

const AMOUNT_OF_SKELETON_ITEMS = 6;

const SkeletonOfEntityList = () => (
  <>
    <SearchInputSkeleton />
    <List>
      {Array.from({ length: AMOUNT_OF_SKELETON_ITEMS }, (_item, itemIndex) => (
        <SkeletonOfListItem key={itemIndex} />
      ))}
    </List>
  </>
);

interface PropsOfLoadedListContent<TItem, TQueryKey extends QueryKey> {
  actionForEmptyList?: ReactNode;
  getKey: (item: TItem) => string;
  getSearchableText: (item: TItem) => string;
  nameOfEntity: string;
  onSearchChange: (value: string) => void;
  queryOptions: UseSuspenseQueryOptions<TItem[], Error, TItem[], TQueryKey>;
  renderItem: (item: TItem) => ReactNode;
  searchLabel: string;
  searchQuery: string;
}

const LoadedListContent = <TItem, TQueryKey extends QueryKey>({
  actionForEmptyList,
  getKey,
  getSearchableText,
  nameOfEntity,
  onSearchChange,
  queryOptions,
  renderItem,
  searchLabel,
  searchQuery,
}: PropsOfLoadedListContent<TItem, TQueryKey>) => {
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
    <>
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
          return <EmptyList action={actionForEmptyList} nameOfEntity={nameOfEntity} />;
        } else if (noResultsWereFound) {
          return (
            <EmptyForNotFoundResultsInList nameOfEntity={nameOfEntity} searchQuery={searchQuery} />
          );
        }
        return (
          <List>
            {filteredItems.map((item) => (
              <Fragment key={getKey(item)}>{renderItem(item)}</Fragment>
            ))}
          </List>
        );
      })()}
    </>
  );
};

interface PropsOfListPage<TItem, TQueryKey extends QueryKey> extends Pick<
  PropsOfLoadedListContent<TItem, TQueryKey>,
  | "getKey"
  | "getSearchableText"
  | "onSearchChange"
  | "queryOptions"
  | "renderItem"
  | "searchQuery"
  | "actionForEmptyList"
> {
  actions?: ReactNode;
  namesOfEntity: NamesOfEntity;
  subtitle?: string;
}

const ListPage = <TItem, TQueryKey extends QueryKey>(props: PropsOfListPage<TItem, TQueryKey>) => (
  <Page
    actions={props.actions}
    subtitle={props.subtitle}
    title={capitalizeFirst(props.namesOfEntity.plural)}
  >
    <div className="flex flex-col gap-3">
      <Suspense fallback={<SkeletonOfEntityList />}>
        <LoadedListContent
          actionForEmptyList={props.actionForEmptyList}
          getKey={props.getKey}
          getSearchableText={props.getSearchableText}
          nameOfEntity={props.namesOfEntity.singular}
          onSearchChange={props.onSearchChange}
          queryOptions={props.queryOptions}
          renderItem={props.renderItem}
          searchLabel={`Search ${props.namesOfEntity.plural}`}
          searchQuery={props.searchQuery}
        />
      </Suspense>
    </div>
  </Page>
);

export { ListPage };
export type { PropsOfListPage };
