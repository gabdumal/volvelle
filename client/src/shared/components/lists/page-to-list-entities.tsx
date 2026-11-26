import {
  type QueryKey,
  type UseSuspenseQueryOptions,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { Fragment, type ReactElement, type ReactNode, Suspense, useMemo } from "react";

import type { NamesOfEntity } from "@/shared/lib/entity";

import { Page, type PropsOfPage } from "@/shared/components/layout/page";
import { EmptyForNotFoundResultsInList } from "@/shared/components/lists/empty-for-not-found-results-in-list";
import { EmptyList } from "@/shared/components/lists/empty-list";
import { List, SkeletonOfItemOnList } from "@/shared/components/lists/list";
import { SearchInput, SearchInputSkeleton } from "@/shared/components/lists/search-input";
import { capitalizeFirst } from "@/shared/lib/strings";
import { EMPTY } from "@/shared/lib/utils";

const KEYS_OF_SKELETON_ITEMS = ["first", "second", "third", "fourth", "fifth", "sixth"] as const;

const SkeletonOfContentForPageToListEntities = () => (
  <>
    <SearchInputSkeleton />
    <List>
      {KEYS_OF_SKELETON_ITEMS.map((key) => (
        <SkeletonOfItemOnList key={key} />
      ))}
    </List>
  </>
);

interface PropsOfContentOfLoadedList<TItem, TQueryKey extends QueryKey> {
  actionForEmptyList?: ReactElement;
  descriptionOfEmptyList?: string;
  getKey: (item: TItem) => string;
  getSearchableText: (item: TItem) => string;
  nameOfEntity: string;
  onSearchChange: (value: string) => void;
  queryOptions: UseSuspenseQueryOptions<TItem[], Error, TItem[], TQueryKey>;
  renderItem: (item: TItem) => ReactNode;
  searchLabel: string;
  searchQuery: string;
}

const ContentOfLoadedList = <TItem, TQueryKey extends QueryKey>({
  actionForEmptyList,
  descriptionOfEmptyList,
  getKey,
  getSearchableText,
  nameOfEntity,
  onSearchChange,
  queryOptions,
  renderItem,
  searchLabel,
  searchQuery,
}: PropsOfContentOfLoadedList<TItem, TQueryKey>) => {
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
          return (
            <EmptyList
              action={actionForEmptyList}
              description={descriptionOfEmptyList}
              nameOfEntity={nameOfEntity}
            />
          );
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

interface PropsOfPageToListEntities<TItem, TQueryKey extends QueryKey> extends Pick<
  PropsOfContentOfLoadedList<TItem, TQueryKey>,
  | "getKey"
  | "getSearchableText"
  | "onSearchChange"
  | "queryOptions"
  | "renderItem"
  | "searchQuery"
  | "actionForEmptyList"
  | "descriptionOfEmptyList"
> {
  actions?: ReactNode;
  namesOfEntity: NamesOfEntity;
  subtitle?: string;
  width?: PropsOfPage["width"];
}

const PageToListEntities = <TItem, TQueryKey extends QueryKey>(
  props: PropsOfPageToListEntities<TItem, TQueryKey>,
) => (
  <Page
    actions={props.actions}
    subtitle={props.subtitle}
    title={capitalizeFirst(props.namesOfEntity.plural)}
    width={props.width}
  >
    <div className="flex flex-col gap-3">
      <Suspense fallback={<SkeletonOfContentForPageToListEntities />}>
        <ContentOfLoadedList
          actionForEmptyList={props.actionForEmptyList}
          descriptionOfEmptyList={props.descriptionOfEmptyList}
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

export { PageToListEntities };
export type { PropsOfPageToListEntities };
