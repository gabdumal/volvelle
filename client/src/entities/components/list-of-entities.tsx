import {
  type QueryKey,
  type UseSuspenseQueryOptions,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { type ReactNode, useMemo } from "react";

import type { EntityOfDetails } from "@/entities/is-entity-of-details";

import { EntityList } from "@/entities/components/entity-list";
import { type DefinitionOfEntity, getNameOfEntity } from "@/entities/definition-of-entity";
import { filterEntitiesOfQuery } from "@/entities/filter-entities-of-query";
import { EmptyForNotFoundResultsInList } from "@/shared/components/lists/empty-for-not-found-results-in-list";
import { EmptyList } from "@/shared/components/lists/empty-list";
import { SearchInput } from "@/shared/components/lists/search-input";
import { EMPTY } from "@/shared/lib/utils";

interface PropsOfListOfEntities<TEntity extends EntityOfDetails, TQueryKey extends QueryKey> {
  actionOfEmptyList?: ReactNode;
  definition: DefinitionOfEntity;
  descriptionOfEmptyList: string;
  onSearchChange: (value: string) => void;
  queryOptions: UseSuspenseQueryOptions<TEntity[], Error, TEntity[], TQueryKey>;
  renderItem: (entity: TEntity) => ReactNode;
  searchQuery: string;
}

const ListOfEntities = <TEntity extends EntityOfDetails, TQueryKey extends QueryKey>({
  actionOfEmptyList,
  definition,
  descriptionOfEmptyList,
  onSearchChange,
  queryOptions,
  renderItem,
  searchQuery,
}: PropsOfListOfEntities<TEntity, TQueryKey>) => {
  const { data: entities } = useSuspenseQuery(queryOptions);
  const filteredEntities = useMemo(
    () => filterEntitiesOfQuery(entities, searchQuery),
    [entities, searchQuery],
  );
  const listIsEmpty = entities.length === EMPTY;
  const emptyState = listIsEmpty ? (
    <EmptyList
      action={actionOfEmptyList}
      definition={definition}
      description={descriptionOfEmptyList}
    />
  ) : (
    <EmptyForNotFoundResultsInList definition={definition} searchQuery={searchQuery} />
  );

  return (
    <div className="flex flex-col gap-3">
      {listIsEmpty ? null : (
        <SearchInput
          amountOfFilteredResults={filteredEntities.length}
          aria-label={`Search ${getNameOfEntity(definition, { grammaticalNumber: "plural" })}`}
          onChange={(event) => {
            onSearchChange(event.currentTarget.value);
          }}
          value={searchQuery}
        />
      )}
      <EntityList
        empty={emptyState}
        getKey={(entity) => entity.id}
        items={filteredEntities}
        renderItem={renderItem}
      />
    </div>
  );
};

export { ListOfEntities };
export type { PropsOfListOfEntities };
